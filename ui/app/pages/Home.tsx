import React, { useState, useCallback, useMemo, useEffect } from "react";
import ReactFlow, {
  Background,
  Controls,
  MiniMap,
  Node,
  Edge,
  useNodesState,
  useEdgesState,
  addEdge,
  Connection,
  Panel,
  MarkerType,
} from "reactflow";
import "reactflow/dist/style.css";

import { useCurrentTheme } from "@dynatrace/strato-components/core";
import {
  Heading,
  Text,
} from "@dynatrace/strato-components/typography";
import { queryExecutionClient } from "@dynatrace-sdk/client-query";

interface Service {
  id: string;
  name: string;
  entityId?: string;
  type?: string;
  status?: "healthy" | "warning" | "critical";
}

interface TopologyData {
  upstream: Service[];
  downstream: Service[];
}

const DQL_QUERY_SERVICES = `// Get unique services that DO NOT call the IDP service (duplicates removed)
fetch dt.entity.service
| filter NOT in(id, classicEntitySelector("""type(SERVICE), fromRelationship.calls(entityId("SERVICE-1DDE9C172D367E6B"))"""))
| filter serviceType != "QUEUE_LISTENER_SERVICE"
| fields id, entity.name
| dedup {entity.name}
| sort entity.name asc`;

const getTopologyQuery = (entityId: string) => `
fetch dt.entity.service
| filter id == "${entityId}"
| fieldsAdd upstream = fetch dt.entity.service
  | filter in(id, classicEntitySelector("""type(SERVICE), toRelationship.calls(entityId("${entityId}"))"""))
  | fields id, entity.name
  | summarize upstreamServices = collectDistinct({id, entity.name})
| fieldsAdd downstream = fetch dt.entity.service
  | filter in(id, classicEntitySelector("""type(SERVICE), fromRelationship.calls(entityId("${entityId}"))"""))
  | fields id, entity.name
  | summarize downstreamServices = collectDistinct({id, entity.name})
| fields upstream, downstream
`;

const NODE_COLORS = [
  "#6366f1", "#8b5cf6", "#ec4899", "#f59e0b", "#10b981", 
  "#06b6d4", "#3b82f6", "#a855f7", "#14b8a6", "#f97316"
];

const injectTimeframe = (query: string, timeframe: string) => {
  // Check if timeframe already exists
  if (query.includes("from:") || query.includes("from :")) return query;
  
  // Find first fetch statement and inject timeframe right after it
  const fetchRegex = /(fetch\s+[\w.]+)/i;
  const match = query.match(fetchRegex);
  
  if (!match) return query;
  
  // Insert timeframe immediately after fetch statement
  return query.replace(fetchRegex, `$1, from: now()-${timeframe}`);
};

const getStatusColor = (status: string, theme: string) => {
  const isDark = theme === "dark";
  switch (status) {
    case "healthy":
      return isDark ? "#14a556" : "#10b163";
    case "warning":
      return isDark ? "#e39c3d" : "#ff9800";
    case "critical":
      return isDark ? "#dc2626" : "#ef4444";
    default:
      return isDark ? "#1496ff" : "#0062cc";
  }
};

const getNodeStyle = (status: string, theme: string) => ({
  background: theme === "dark" ? "#1e293b" : "#ffffff",
  border: `2px solid ${getStatusColor(status, theme)}`,
  borderRadius: "12px",
  padding: "16px 20px",
  minWidth: "180px",
  boxShadow: theme === "dark" 
    ? "0 4px 12px rgba(0, 0, 0, 0.5)" 
    : "0 4px 12px rgba(0, 0, 0, 0.15)",
  color: theme === "dark" ? "#f1f5f9" : "#1e293b",
  fontSize: "14px",
  fontWeight: 500,
});

export const Home = () => {
  const theme = useCurrentTheme();
  const [selectedService, setSelectedService] = useState<Service | null>(null);
  const [services, setServices] = useState<Service[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingTopology, setLoadingTopology] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [topology, setTopology] = useState<TopologyData>({ upstream: [], downstream: [] });
  
  const [customQuery, setCustomQuery] = useState(DQL_QUERY_SERVICES);
  const [appliedQuery, setAppliedQuery] = useState(DQL_QUERY_SERVICES);
  const [timeframe, setTimeframe] = useState("2h");
  const [appliedTimeframe, setAppliedTimeframe] = useState("2h");
  
  const timeframeOptions = ["15m", "1h", "2h", "6h", "12h", "24h"];

  const handleRunQuery = () => {
    setAppliedQuery(customQuery);
    setAppliedTimeframe(timeframe);
  };

  // Fetch all services NOT calling IDP
  useEffect(() => {
    const fetchServices = async () => {
      try {
        setLoading(true);
        setError(null);
        
        const finalQuery = injectTimeframe(appliedQuery, appliedTimeframe);
        
        const result = await queryExecutionClient.queryExecute({ 
          body: { 
            query: finalQuery,
            requestTimeoutMilliseconds: 60000,
            fetchTimeoutSeconds: 60
          } 
        });
        
        console.log("Services query result:", result);
        
        if (result.state === "SUCCEEDED") {
          if (result.result?.records && result.result.records.length > 0) {
            const serviceData: Service[] = result.result.records.map((record: any, index: number) => ({
              id: String(index + 1),
              entityId: record.id || "",
              name: record["entity.name"] || record.entityName || "Unknown Service",
              type: "Service",
              status: "healthy" as const,
            }));
            
            setServices(serviceData);
            if (serviceData.length > 0 && !selectedService) {
              setSelectedService(serviceData[0]);
            }
          } else {
            setError(`Query succeeded but returned ${result.result?.records?.length || 0} records`);
          }
        } else if (result.state === "RUNNING") {
          setError("Query timeout - the query is taking too long.");
        } else {
          setError(`Query state: ${result.state}`);
        }
      } catch (err: any) {
        console.error("Error fetching services:", err);
        setError(err.message || "Failed to fetch services");
      } finally {
        setLoading(false);
      }
    };

    fetchServices();
  }, [appliedQuery, appliedTimeframe]);

  // Fetch topology when service is selected
  useEffect(() => {
    if (!selectedService?.entityId) {
      setTopology({ upstream: [], downstream: [] });
      return;
    }

    const fetchTopology = async () => {
      try {
        setLoadingTopology(true);
        
        // Upstream services (services calling this one) - INCOMING calls
        // fromRelationship = services that have a relationship FROM them TO this service (they call this)
        const upstreamBaseQuery = `fetch dt.entity.service | filter in(id, classicEntitySelector("""type(SERVICE), fromRelationship.calls(entityId("${selectedService.entityId!}"))""")) | fields id, entity.name | limit 100`;
        const upstreamQuery = injectTimeframe(upstreamBaseQuery, appliedTimeframe);
        
        // Downstream services (services called by this one) - OUTGOING calls  
        // toRelationship = services that have a relationship TO them FROM this service (this calls them)
        const downstreamBaseQuery = `fetch dt.entity.service | filter in(id, classicEntitySelector("""type(SERVICE), toRelationship.calls(entityId("${selectedService.entityId!}"))""")) | fields id, entity.name | limit 100`;
        const downstreamQuery = injectTimeframe(downstreamBaseQuery, appliedTimeframe);

        const [upstreamResult, downstreamResult] = await Promise.all([
          queryExecutionClient.queryExecute({
            body: { query: upstreamQuery, requestTimeoutMilliseconds: 30000, fetchTimeoutSeconds: 30 }
          }),
          queryExecutionClient.queryExecute({
            body: { query: downstreamQuery, requestTimeoutMilliseconds: 30000, fetchTimeoutSeconds: 30 }
          })
        ]);

        console.log("Upstream query (incoming calls - fromRelationship):", upstreamQuery);
        console.log("Upstream result:", upstreamResult);
        console.log("Downstream query (outgoing calls - toRelationship):", downstreamQuery);
        console.log("Downstream result:", downstreamResult);

        const upstream: Service[] = [];
        const downstream: Service[] = [];

        if (upstreamResult.state === "SUCCEEDED" && upstreamResult.result?.records) {
          upstreamResult.result.records.forEach((record: any, i: number) => {
            upstream.push({
              id: `up-${i}`,
              entityId: record.id,
              name: record["entity.name"] || "Unknown",
              status: "healthy" as const,
            });
          });
        }

        if (downstreamResult.state === "SUCCEEDED" && downstreamResult.result?.records) {
          downstreamResult.result.records.forEach((record: any, i: number) => {
            downstream.push({
              id: `down-${i}`,
              entityId: record.id,
              name: record["entity.name"] || "Unknown",
              status: "healthy" as const,
            });
          });
        }

        console.log("Parsed upstream (incoming):", upstream);
        console.log("Parsed downstream (outgoing):", downstream);

        setTopology({ upstream, downstream });
      } catch (err: any) {
        console.error("Error fetching topology:", err);
      } finally {
        setLoadingTopology(false);
      }
    };

    fetchTopology();
  }, [selectedService, appliedTimeframe]);

  // Generate topology nodes and edges
  const { nodes: topologyNodes, edges: topologyEdges } = useMemo(() => {
    if (!selectedService) {
      return { nodes: [], edges: [] };
    }

    const nodes: Node[] = [];
    const edges: Edge[] = [];

    // Center node (selected service)
    nodes.push({
      id: "center",
      type: "default",
      position: { x: 400, y: 300 },
      data: { 
        label: (
          <div style={{ 
            textAlign: "center", 
            padding: "4px",
            maxWidth: "180px",
            overflow: "hidden"
          }}>
            <div style={{ 
              fontWeight: 700, 
              fontSize: "14px", 
              marginBottom: "4px", 
              color: "#ffffff",
              wordWrap: "break-word",
              lineHeight: "1.3"
            }}>
              {selectedService.name}
            </div>
            <div style={{ fontSize: "10px", opacity: 0.9, color: "#e0e0e0" }}>SELECTED</div>
          </div>
        )
      },
      style: {
        background: "linear-gradient(135deg, #667eea 0%, #764ba2 100%)",
        border: "3px solid #fff",
        borderRadius: "16px",
        padding: "16px 20px",
        minWidth: "200px",
        maxWidth: "220px",
        color: "#fff",
        boxShadow: "0 10px 40px rgba(102, 126, 234, 0.4)",
      },
    });

    // Upstream services (calling this service)
    topology.upstream.forEach((service, index) => {
      const angle = (Math.PI * 1.5) + (index * (Math.PI / Math.max(topology.upstream.length, 1)));
      const radius = 250;
      const x = 400 + radius * Math.cos(angle);
      const y = 300 + radius * Math.sin(angle);
      const color = NODE_COLORS[index % NODE_COLORS.length];

      nodes.push({
        id: `upstream-${index}`,
        type: "default",
        position: { x: x - 90, y: y - 40 },
        data: { 
          label: (
            <div style={{ 
              color: "#ffffff", 
              fontWeight: 600, 
              fontSize: "12px", 
              textAlign: "center",
              wordWrap: "break-word",
              lineHeight: "1.3",
              maxWidth: "160px",
              overflow: "hidden"
            }}>
              {service.name}
            </div>
          )
        },
        style: {
          background: `linear-gradient(135deg, ${color}dd 0%, ${color}99 100%)`,
          border: `2px solid ${color}`,
          borderRadius: "12px",
          padding: "12px 14px",
          minWidth: "180px",
          maxWidth: "180px",
          minHeight: "60px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: `0 4px 15px ${color}40`,
        },
      });

      edges.push({
        id: `e-upstream-${index}`,
        source: `upstream-${index}`,
        target: "center",
        animated: true,
        style: { stroke: color, strokeWidth: 3 },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: color,
          width: 25,
          height: 25,
        },
        label: "incoming call",
        labelStyle: { fill: color, fontWeight: 600, fontSize: 11 },
        labelBgStyle: { fill: theme === "dark" ? "#1e293b" : "#fff", fillOpacity: 0.9 },
      });
    });

    // Downstream services (called by this service)
    topology.downstream.forEach((service, index) => {
      const angle = (Math.PI * 0.5) + (index * (Math.PI / Math.max(topology.downstream.length, 1)));
      const radius = 250;
      const x = 400 + radius * Math.cos(angle);
      const y = 300 + radius * Math.sin(angle);
      const color = NODE_COLORS[(index + 5) % NODE_COLORS.length];

      nodes.push({
        id: `downstream-${index}`,
        type: "default",
        position: { x: x - 90, y: y - 40 },
        data: { 
          label: (
            <div style={{ 
              color: "#ffffff", 
              fontWeight: 600, 
              fontSize: "12px", 
              textAlign: "center",
              wordWrap: "break-word",
              lineHeight: "1.3",
              maxWidth: "160px",
              overflow: "hidden"
            }}>
              {service.name}
            </div>
          )
        },
        style: {
          background: `linear-gradient(135deg, ${color}dd 0%, ${color}99 100%)`,
          border: `2px solid ${color}`,
          borderRadius: "12px",
          padding: "12px 14px",
          minWidth: "180px",
          maxWidth: "180px",
          minHeight: "60px",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          boxShadow: `0 4px 15px ${color}40`,
        },
      });

      edges.push({
        id: `e-downstream-${index}`,
        source: "center",
        target: `downstream-${index}`,
        animated: true,
        style: { stroke: color, strokeWidth: 3 },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: color,
          width: 25,
          height: 25,
        },
        label: "outgoing call",
        labelStyle: { fill: color, fontWeight: 600, fontSize: 11 },
        labelBgStyle: { fill: theme === "dark" ? "#1e293b" : "#fff", fillOpacity: 0.9 },
      });
    });

    return { nodes, edges };
  }, [selectedService, topology, theme]);

  const [nodes, setNodes, onNodesChange] = useNodesState(topologyNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(topologyEdges);

  // Update nodes/edges when topology changes
  useEffect(() => {
    setNodes(topologyNodes);
    setEdges(topologyEdges);
  }, [topologyNodes, topologyEdges, setNodes, setEdges]);

  const onConnect = useCallback(
    (params: Connection) => setEdges((eds) => addEdge(params, eds)),
    [setEdges]
  );

  if (loading) {
    return (
      <div style={{ 
        display: "flex", 
        justifyContent: "center", 
        alignItems: "center", 
        height: "calc(100vh - 60px)",
        background: theme === "dark" ? "#0f172a" : "#f8fafc",
      }}>
        <div style={{ textAlign: "center" }}>
          <div style={{ 
            width: "48px", 
            height: "48px", 
            border: "4px solid #1496ff", 
            borderTopColor: "transparent",
            borderRadius: "50%",
            animation: "spin 1s linear infinite",
            margin: "0 auto"
          }} />
          <Text style={{ marginTop: "16px" }}>Loading services from Dynatrace...</Text>
          <style>{`
            @keyframes spin {
              to { transform: rotate(360deg); }
            }
          `}</style>
        </div>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ 
        display: "flex", 
        justifyContent: "center", 
        alignItems: "center", 
        height: "calc(100vh - 60px)",
        background: theme === "dark" ? "#0f172a" : "#f8fafc",
      }}>
        <div style={{ textAlign: "center", color: "#ef4444" }}>
          <Heading level={4}>Error loading services</Heading>
          <Text style={{ marginTop: "8px" }}>{error}</Text>
        </div>
      </div>
    );
  }

  return (
    <div style={{ 
      display: "flex", 
      height: "calc(100vh - 60px)",
      background: theme === "dark" ? "#0f172a" : "#f8fafc",
    }}>
      {/* Left Sidebar - Service List */}
      <div style={{
        width: "320px",
        borderRight: theme === "dark" ? "1px solid #334155" : "1px solid #e2e8f0",
        display: "flex",
        flexDirection: "column",
        background: theme === "dark" ? "#1e293b" : "#ffffff",
      }}>
        <div style={{ padding: "20px", borderBottom: theme === "dark" ? "1px solid #334155" : "1px solid #e2e8f0" }}>
          <Heading level={4}>Services ({services.length})</Heading>
          <Text style={{ fontSize: "12px", opacity: 0.7, marginTop: "4px" }}>
            Services NOT calling IDP on 443
          </Text>
        </div>
        
        {/* DQL Query Editor */}
        <div style={{
          padding: "16px",
          borderBottom: theme === "dark" ? "1px solid #334155" : "1px solid #e2e8f0",
        }}>
          <Text style={{ fontSize: "12px", fontWeight: 600, marginBottom: "8px" }}>Custom DQL Query</Text>
          <textarea
            value={customQuery}
            onChange={(e) => setCustomQuery(e.target.value)}
            style={{
              width: "100%",
              minHeight: "120px",
              padding: "10px",
              fontSize: "11px",
              fontFamily: "monospace",
              borderRadius: "6px",
              border: theme === "dark" ? "1px solid #334155" : "1px solid #cbd5e1",
              background: theme === "dark" ? "#0f172a" : "#ffffff",
              color: theme === "dark" ? "#f1f5f9" : "#1e293b",
              resize: "vertical",
            }}
          />
          
          <div style={{ display: "flex", gap: "8px", marginTop: "12px", alignItems: "flex-end" }}>
            <div style={{ flex: 1 }}>
              <Text style={{ fontSize: "11px", fontWeight: 600, marginBottom: "4px" }}>Timeframe</Text>
              <select
                value={timeframe}
                onChange={(e) => setTimeframe(e.target.value)}
                style={{
                  width: "100%",
                  padding: "8px",
                  borderRadius: "6px",
                  border: theme === "dark" ? "1px solid #334155" : "1px solid #cbd5e1",
                  background: theme === "dark" ? "#0f172a" : "#ffffff",
                  color: theme === "dark" ? "#f1f5f9" : "#1e293b",
                }}
              >
                {timeframeOptions.map(opt => (
                  <option key={opt} value={opt}>Last {opt}</option>
                ))}
              </select>
            </div>
            <button
              onClick={handleRunQuery}
              disabled={loading}
              style={{
                padding: "8px 16px",
                borderRadius: "6px",
                border: "none",
                background: loading ? "#64748b" : "#6366f1",
                color: "#ffffff",
                fontWeight: 600,
                cursor: loading ? "not-allowed" : "pointer",
                fontSize: "13px",
              }}
            >
              {loading ? "Running..." : "Run Query"}
            </button>
          </div>
          <Text style={{ fontSize: "10px", opacity: 0.6, marginTop: "6px" }}>
            Timeframe auto-appends to fetch statement
          </Text>
        </div>
        
        {/* Scrollable Service List */}
        <div style={{ 
          flex: 1, 
          overflowY: "auto",
          padding: "12px",
        }}>
          {services.map((service) => (
            <div
              key={service.id}
              onClick={() => setSelectedService(service)}
              style={{
                padding: "14px 16px",
                marginBottom: "8px",
                borderRadius: "8px",
                cursor: "pointer",
                background: selectedService?.id === service.id
                  ? (theme === "dark" ? "#334155" : "#f1f5f9")
                  : (theme === "dark" ? "#0f172a" : "#ffffff"),
                border: `2px solid ${getStatusColor(service.status || "healthy", theme)}`,
                transition: "all 0.2s ease",
              }}
              onMouseEnter={(e) => {
                e.currentTarget.style.transform = "translateX(4px)";
              }}
              onMouseLeave={(e) => {
                e.currentTarget.style.transform = "translateX(0)";
              }}
            >
              <div style={{ 
                display: "flex", 
                justifyContent: "space-between", 
                alignItems: "center",
                marginBottom: "6px"
              }}>
                <Text style={{ fontWeight: 600, fontSize: "14px" }}>{service.name}</Text>
                <div style={{
                  width: "8px",
                  height: "8px",
                  borderRadius: "50%",
                  background: getStatusColor(service.status || "healthy", theme),
                }}></div>
              </div>
              <div style={{ display: "flex", gap: "12px", fontSize: "12px", opacity: 0.8 }}>
                <Text>Type: {service.type || "Service"}</Text>
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* Right Side - Interactive Topology */}
      <div style={{ flex: 1, display: "flex", flexDirection: "column" }}>
        <div style={{ 
          padding: "20px", 
          borderBottom: theme === "dark" ? "1px solid #334155" : "1px solid #e2e8f0",
          background: theme === "dark" ? "#1e293b" : "#ffffff",
        }}>
          <Heading level={4}>
            {selectedService ? `Topology for: ${selectedService.name}` : "Service Topology"}
          </Heading>
          <Text style={{ fontSize: "13px", opacity: 0.7, marginTop: "4px" }}>
            {selectedService 
              ? `Showing ${topology.upstream.length} incoming and ${topology.downstream.length} outgoing services` 
              : "Select a service from the list to view its topology"}
          </Text>
        </div>

        {/* Topology Canvas */}
        <div style={{ flex: 1, position: "relative" }}>
          {!selectedService ? (
            <div style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              height: "100%",
              background: theme === "dark" ? "#0f172a" : "#f8fafc",
            }}>
              <div style={{ textAlign: "center", opacity: 0.6 }}>
                <div style={{ fontSize: "64px", marginBottom: "16px" }}>🔍</div>
                <Heading level={3}>Select a Service</Heading>
                <Text style={{ marginTop: "8px" }}>
                  Click on any service from the left panel to view its topology
                </Text>
              </div>
            </div>
          ) : loadingTopology ? (
            <div style={{
              display: "flex",
              justifyContent: "center",
              alignItems: "center",
              height: "100%",
              background: theme === "dark" ? "#0f172a" : "#f8fafc",
            }}>
              <div style={{ textAlign: "center" }}>
                <div style={{ 
                  width: "48px", 
                  height: "48px", 
                  border: "4px solid #667eea", 
                  borderTopColor: "transparent",
                  borderRadius: "50%",
                  animation: "spin 1s linear infinite",
                  margin: "0 auto"
                }} />
                <Text style={{ marginTop: "16px" }}>Loading topology...</Text>
              </div>
            </div>
          ) : (
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              style={{
                background: theme === "dark" ? "#0f172a" : "#f8fafc",
              }}
            >
              <Background 
                color={theme === "dark" ? "#334155" : "#cbd5e1"} 
                gap={20}
                size={2}
              />
              <Controls 
                style={{
                  background: theme === "dark" ? "#1e293b" : "#ffffff",
                  border: theme === "dark" ? "1px solid #334155" : "1px solid #e2e8f0",
                }}
              />
              <MiniMap 
                nodeColor={() => "#667eea"}
                style={{
                  background: theme === "dark" ? "#1e293b" : "#ffffff",
                  border: theme === "dark" ? "1px solid #334155" : "1px solid #e2e8f0",
                }}
              />
              <Panel position="top-right" style={{ margin: "10px" }}>
                <div style={{
                  background: theme === "dark" ? "#1e293b" : "#ffffff",
                  padding: "12px 16px",
                  borderRadius: "8px",
                  border: theme === "dark" ? "1px solid #334155" : "1px solid #e2e8f0",
                  fontSize: "12px",
                }}>
                  <div style={{ display: "flex", gap: "16px", alignItems: "center", flexDirection: "column" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <div style={{ width: "12px", height: "12px", borderRadius: "50%", background: "#667eea" }}></div>
                      <Text>Incoming (calls this service)</Text>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <div style={{ width: "12px", height: "12px", borderRadius: "50%", background: "#10b981" }}></div>
                      <Text>Outgoing (called by this service)</Text>
                    </div>
                  </div>
                </div>
              </Panel>
            </ReactFlow>
          )}
        </div>
      </div>
    </div>
  );
};
