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
import { Surface, Flex } from "@dynatrace/strato-components/layouts";
import { Button } from "@dynatrace/strato-components/buttons";
import { ProgressCircle } from "@dynatrace/strato-components/content";
import { Heading, Text } from "@dynatrace/strato-components/typography";
import { Select } from "@dynatrace/strato-components-preview/forms";
import { CodeEditor } from "@dynatrace/strato-components-preview/editors";
import { FormField, Label } from "@dynatrace/strato-components-preview/forms";
import Colors from "@dynatrace/strato-design-tokens/colors";
import { queryExecutionClient } from "@dynatrace-sdk/client-query";
import { sendIntent } from "@dynatrace-sdk/navigation";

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

// Navigate to service explorer in the same window using Dynatrace intent system
const openServiceExplorer = (entityId: string): void => {
  // sendIntent navigates in the same window (not a new tab)
  // dt.entity.service is the standard intent key for opening service entities
  sendIntent({ "dt.entity.service": entityId });
};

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

export const Topology = () => {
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
            padding: "8px",
          }}>
            <div style={{
              fontSize: "10px",
              fontWeight: 500,
              letterSpacing: "0.5px",
              marginBottom: "6px",
              opacity: 0.8,
              textTransform: "uppercase",
            }}>
              ● SELECTED SERVICE
            </div>
            <div style={{
              fontWeight: 600,
              fontSize: "14px",
              lineHeight: "1.4",
              wordWrap: "break-word",
              marginBottom: "8px",
            }}>
              {selectedService.name}
            </div>
            <span
              onClick={(e) => {
                e.stopPropagation();
                openServiceExplorer(selectedService.entityId || '');
              }}
              style={{
                fontSize: "11px",
                color: theme === "dark" ? "#93c5fd" : "#0369a1",
                textDecoration: "none",
                display: "inline-flex",
                alignItems: "center",
                gap: "4px",
                cursor: "pointer",
              }}
            >
              View in Explorer →
            </span>
          </div>
        )
      },
      style: {
        background: theme === "dark" ? "#1e3a5f" : "#e0f2fe",
        border: theme === "dark" ? "2px solid #3b82f6" : "2px solid #0284c7",
        borderRadius: "12px",
        padding: "12px 16px",
        minWidth: "200px",
        maxWidth: "240px",
        color: theme === "dark" ? "#f0f9ff" : "#0c4a6e",
        boxShadow: theme === "dark"
          ? "0 8px 32px rgba(59, 130, 246, 0.3)"
          : "0 8px 32px rgba(2, 132, 199, 0.2)",
      },
    });

    // Upstream services (calling this service)
    topology.upstream.forEach((service, index) => {
      const angle = (Math.PI * 1.5) + (index * (Math.PI / Math.max(topology.upstream.length, 1)));
      const radius = 280;
      const x = 400 + radius * Math.cos(angle);
      const y = 300 + radius * Math.sin(angle);

      nodes.push({
        id: `upstream-${index}`,
        type: "default",
        position: { x: x - 90, y: y - 35 },
        data: {
          label: (
            <div style={{
              padding: "4px",
              textAlign: "center",
            }}>
              <div style={{
                fontSize: "9px",
                fontWeight: 500,
                letterSpacing: "0.3px",
                marginBottom: "4px",
                opacity: 0.7,
              }}>
                ↓ CALLS THIS
              </div>
              <div style={{
                fontWeight: 600,
                fontSize: "12px",
                lineHeight: "1.3",
                wordWrap: "break-word",
                marginBottom: "6px",
              }}>
                {service.name}
              </div>
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  openServiceExplorer(service.entityId || '');
                }}
                style={{
                  fontSize: "10px",
                  color: theme === "dark" ? "#86efac" : "#166534",
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "3px",
                  cursor: "pointer",
                }}
              >
                View →
              </span>
            </div>
          )
        },
        style: {
          background: theme === "dark" ? "#14532d" : "#dcfce7",
          border: theme === "dark" ? "2px solid #22c55e" : "2px solid #16a34a",
          borderRadius: "10px",
          padding: "10px 14px",
          minWidth: "180px",
          maxWidth: "200px",
          color: theme === "dark" ? "#f0fdf4" : "#14532d",
          boxShadow: theme === "dark"
            ? "0 4px 16px rgba(34, 197, 94, 0.25)"
            : "0 4px 16px rgba(22, 163, 74, 0.15)",
        },
      });

      edges.push({
        id: `e-upstream-${index}`,
        source: `upstream-${index}`,
        target: "center",
        animated: true,
        style: {
          stroke: theme === "dark" ? "#22c55e" : "#16a34a",
          strokeWidth: 2
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: theme === "dark" ? "#22c55e" : "#16a34a",
          width: 12,
          height: 12,
        },
        labelStyle: {
          fill: theme === "dark" ? "#86efac" : "#166534",
          fontWeight: 500,
          fontSize: 10
        },
        labelBgStyle: {
          fill: theme === "dark" ? "#1e293b" : "#ffffff",
          fillOpacity: 0.9
        },
      });
    });

    // Downstream services (called by this service)
    topology.downstream.forEach((service, index) => {
      const angle = (Math.PI * 0.5) + (index * (Math.PI / Math.max(topology.downstream.length, 1)));
      const radius = 280;
      const x = 400 + radius * Math.cos(angle);
      const y = 300 + radius * Math.sin(angle);

      nodes.push({
        id: `downstream-${index}`,
        type: "default",
        position: { x: x - 90, y: y - 35 },
        data: {
          label: (
            <div style={{
              padding: "4px",
              textAlign: "center",
            }}>
              <div style={{
                fontSize: "9px",
                fontWeight: 500,
                letterSpacing: "0.3px",
                marginBottom: "4px",
                opacity: 0.7,
              }}>
                ↑ CALLED BY THIS
              </div>
              <div style={{
                fontWeight: 600,
                fontSize: "12px",
                lineHeight: "1.3",
                wordWrap: "break-word",
                marginBottom: "6px",
              }}>
                {service.name}
              </div>
              <span
                onClick={(e) => {
                  e.stopPropagation();
                  openServiceExplorer(service.entityId || '');
                }}
                style={{
                  fontSize: "10px",
                  color: theme === "dark" ? "#fcd34d" : "#92400e",
                  textDecoration: "none",
                  display: "inline-flex",
                  alignItems: "center",
                  gap: "3px",
                  cursor: "pointer",
                }}
              >
                View →
              </span>
            </div>
          )
        },
        style: {
          background: theme === "dark" ? "#451a03" : "#fef3c7",
          border: theme === "dark" ? "2px solid #f59e0b" : "2px solid #d97706",
          borderRadius: "10px",
          padding: "10px 14px",
          minWidth: "180px",
          maxWidth: "200px",
          color: theme === "dark" ? "#fef3c7" : "#78350f",
          boxShadow: theme === "dark"
            ? "0 4px 16px rgba(245, 158, 11, 0.25)"
            : "0 4px 16px rgba(217, 119, 6, 0.15)",
        },
      });

      edges.push({
        id: `e-downstream-${index}`,
        source: "center",
        target: `downstream-${index}`,
        animated: true,
        style: {
          stroke: theme === "dark" ? "#f59e0b" : "#d97706",
          strokeWidth: 2
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: theme === "dark" ? "#f59e0b" : "#d97706",
          width: 12,
          height: 12,
        },
        labelStyle: {
          fill: theme === "dark" ? "#fcd34d" : "#92400e",
          fontWeight: 500,
          fontSize: 10
        },
        labelBgStyle: {
          fill: theme === "dark" ? "#1e293b" : "#ffffff",
          fillOpacity: 0.9
        },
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
      <Flex
        justifyContent="center"
        alignItems="center"
        style={{ height: "calc(100vh - 60px)" }}
      >
        <Flex flexDirection="column" alignItems="center" gap={16}>
          <ProgressCircle aria-label="Loading services" />
          <Text>Loading services from Dynatrace...</Text>
        </Flex>
      </Flex>
    );
  }

  if (error) {
    return (
      <Flex
        justifyContent="center"
        alignItems="center"
        style={{ height: "calc(100vh - 60px)" }}
      >
        <Flex flexDirection="column" alignItems="center" gap={8}>
          <Heading level={4}>Error loading services</Heading>
          <Text>{error}</Text>
        </Flex>
      </Flex>
    );
  }

  return (
    <Flex style={{ height: "calc(100vh - 60px)" }}>
      {/* Left Sidebar - Service List */}
      <Surface
        elevation="raised"
        style={{
          width: "320px",
          borderRight: `1px solid ${Colors.Border.Neutral.Default}`,
          display: "flex",
          flexDirection: "column",
        }}
      >
        <Flex
          flexDirection="column"
          gap={4}
          style={{
            padding: "20px",
            borderBottom: `1px solid ${Colors.Border.Neutral.Default}`,
          }}
        >
          <Heading level={4}>Services ({services.length})</Heading>
          <Text style={{ fontSize: "12px", opacity: 0.7 }}>
            Services NOT calling IDP on 443
          </Text>
        </Flex>

        {/* DQL Query Editor */}
        <Flex
          flexDirection="column"
          gap={12}
          style={{
            padding: "16px",
            borderBottom: `1px solid ${Colors.Border.Neutral.Default}`,
          }}
        >
          <FormField>
            <Label>Custom DQL Query</Label>
            <CodeEditor
              value={customQuery}
              onChange={(value) => setCustomQuery(value || "")}
              language="other"
              style={{ minHeight: "120px" }}
            />
          </FormField>

          <Flex gap={8} alignItems="flex-end">
            <Flex flexItem flexGrow={1} flexDirection="column">
              <FormField>
                <Label>Timeframe</Label>
                <Select
                  value={timeframe}
                  onChange={(value) => setTimeframe(value as string)}
                >
                  {timeframeOptions.map((opt) => (
                    <Select.Option key={opt} value={opt}>
                      Last {opt}
                    </Select.Option>
                  ))}
                </Select>
              </FormField>
            </Flex>
            <Button onClick={handleRunQuery} disabled={loading}>
              {loading ? "Running..." : "Run Query"}
            </Button>
          </Flex>
          <Text style={{ fontSize: "10px", opacity: 0.6 }}>
            Timeframe auto-appends to fetch statement
          </Text>
        </Flex>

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
      </Surface>

      {/* Right Side - Interactive Topology */}
      <Flex flexItem flexGrow={1} flexDirection="column">
        <Surface
          elevation="raised"
          style={{
            padding: "20px",
            borderBottom: `1px solid ${Colors.Border.Neutral.Default}`,
          }}
        >
          <Heading level={4}>
            {selectedService ? `Topology for: ${selectedService.name}` : "Service Topology"}
          </Heading>
          <Text style={{ fontSize: "13px", opacity: 0.7, marginTop: "4px" }}>
            {selectedService
              ? `Showing ${topology.upstream.length} incoming and ${topology.downstream.length} outgoing services`
              : "Select a service from the list to view its topology"}
          </Text>
        </Surface>

        {/* Topology Canvas */}
        <div style={{ flex: 1, position: "relative", height: "100%", minHeight: "400px" }}>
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
            <Flex
              justifyContent="center"
              alignItems="center"
              style={{ height: "100%" }}
            >
              <Flex flexDirection="column" alignItems="center" gap={16}>
                <ProgressCircle aria-label="Loading topology" />
                <Text>Loading topology...</Text>
              </Flex>
            </Flex>
          ) : (
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              onConnect={onConnect}
              fitView
              fitViewOptions={{ padding: 0.5, maxZoom: 0.8 }}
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
                nodeColor={(node) => {
                  if (node.id === 'center') return theme === "dark" ? "#3b82f6" : "#0284c7";
                  if (node.id.startsWith('upstream')) return theme === "dark" ? "#22c55e" : "#16a34a";
                  return theme === "dark" ? "#f59e0b" : "#d97706";
                }}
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
                  fontSize: "11px",
                }}>
                  <div style={{ display: "flex", gap: "12px", alignItems: "flex-start", flexDirection: "column" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <div style={{ width: "14px", height: "14px", borderRadius: "4px", background: theme === "dark" ? "#3b82f6" : "#0284c7" }}></div>
                      <Text style={{ fontSize: "11px" }}>Selected Service</Text>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <div style={{ width: "14px", height: "14px", borderRadius: "4px", background: theme === "dark" ? "#22c55e" : "#16a34a" }}></div>
                      <Text style={{ fontSize: "11px" }}>Upstream (calls this)</Text>
                    </div>
                    <div style={{ display: "flex", alignItems: "center", gap: "8px" }}>
                      <div style={{ width: "14px", height: "14px", borderRadius: "4px", background: theme === "dark" ? "#f59e0b" : "#d97706" }}></div>
                      <Text style={{ fontSize: "11px" }}>Downstream (called by this)</Text>
                    </div>
                  </div>
                </div>
              </Panel>
            </ReactFlow>
          )}
        </div>
      </Flex>
    </Flex>
  );
};
