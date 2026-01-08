import React from "react";
import { Link } from "react-router-dom";
import { Surface, Flex } from "@dynatrace/strato-components/layouts";
import { Heading, Text } from "@dynatrace/strato-components/typography";
import { useCurrentTheme } from "@dynatrace/strato-components/core";
import {
    ServicesIcon,
    NetworkIcon,
    ConnectorIcon,
    ExternalLinkIcon,
    ResearchIcon,
    BarChartIcon,
    SettingIcon,
} from "@dynatrace/strato-icons";

// Overview card with progress bar
interface OverviewCardProps {
    icon: React.ReactNode;
    title: string;
    count: number;
    warningCount?: number;
    progressPercent?: number;
    isHealthy?: boolean;
}

const OverviewCard = ({
    icon,
    title,
    count,
    warningCount,
    progressPercent = 100,
    isHealthy = true,
}: OverviewCardProps) => {
    return (
        <Surface elevation="raised" style={{ padding: "16px", borderRadius: "8px" }}>
            <Flex justifyContent="space-between" alignItems="center">
                <Flex alignItems="center" gap={8}>
                    {icon}
                    <Text style={{ fontWeight: 500 }}>{title}</Text>
                </Flex>
                <Flex alignItems="center" gap={8}>
                    {warningCount !== undefined && (
                        <Text style={{ color: "#dc2626", fontWeight: 500 }}>◆ {warningCount}</Text>
                    )}
                    <Text style={{ color: "#2563eb", fontWeight: 500 }}>● {count}</Text>
                </Flex>
            </Flex>
            <div style={{
                marginTop: "12px",
                height: "6px",
                backgroundColor: "#e5e7eb",
                borderRadius: "3px",
            }}>
                <div style={{
                    width: `${progressPercent}%`,
                    height: "100%",
                    backgroundColor: isHealthy ? "#10b981" : "#dc2626",
                    borderRadius: "3px",
                }} />
            </div>
        </Surface>
    );
};

// Simple stat item
interface StatItemProps {
    icon: React.ReactNode;
    title: string;
    count: number;
}

const StatItem = ({ icon, title, count }: StatItemProps) => (
    <Flex alignItems="center" gap={8}>
        {icon}
        <Text style={{ fontWeight: 500 }}>{title}</Text>
        <Text style={{ color: "#2563eb", fontWeight: 500, marginLeft: "8px" }}>● {count}</Text>
    </Flex>
);

// Dashboard card
interface DashboardCardProps {
    icon: React.ReactNode;
    title: string;
    description: string;
    to: string;
    external?: boolean;
}

const DashboardCard = ({ icon, title, description, to, external = false }: DashboardCardProps) => {
    const cardContent = (
        <Surface elevation="raised" style={{ padding: "16px", borderRadius: "8px" }}>
            <Flex justifyContent="space-between" alignItems="flex-start" style={{ marginBottom: "8px" }}>
                <Flex alignItems="center" gap={8}>
                    {icon}
                    <Text style={{ fontWeight: 600 }}>{title}</Text>
                </Flex>
                <ExternalLinkIcon size="small" />
            </Flex>
            <Text style={{ fontSize: "13px", color: "#6b7280", lineHeight: 1.5 }}>{description}</Text>
        </Surface>
    );

    if (external) {
        return <a href={to} target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>{cardContent}</a>;
    }
    return <Link to={to} style={{ textDecoration: "none" }}>{cardContent}</Link>;
};

export const Dashboard = () => {
    return (
        <div style={{
            display: "flex",
            flexDirection: "column",
            height: "calc(100vh - 60px)",
            overflow: "hidden",
        }}>
            {/* Main scrollable content area */}
            <div style={{
                flex: 1,
                overflow: "auto",
                padding: "24px 32px",
            }}>
                <div style={{ maxWidth: "1200px", margin: "0 auto" }}>

                    {/* Overview Section */}
                    <section style={{ marginBottom: "24px" }}>
                        <Heading level={5} style={{ marginBottom: "16px" }}>Overview</Heading>

                        {/* Row 1: 2 cards */}
                        <div style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: "16px",
                            marginBottom: "16px",
                        }}>
                            <OverviewCard
                                icon={<ServicesIcon />}
                                title="Services"
                                count={175}
                                progressPercent={100}
                                isHealthy={true}
                            />
                            <OverviewCard
                                icon={<ConnectorIcon />}
                                title="Connections"
                                count={342}
                                warningCount={12}
                                progressPercent={96}
                                isHealthy={false}
                            />
                        </div>

                        {/* Row 2: 2 cards */}
                        <div style={{
                            display: "grid",
                            gridTemplateColumns: "1fr 1fr",
                            gap: "16px",
                            marginBottom: "16px",
                        }}>
                            <OverviewCard
                                icon={<NetworkIcon />}
                                title="Upstream Services"
                                count={89}
                                progressPercent={100}
                                isHealthy={true}
                            />
                            <OverviewCard
                                icon={<NetworkIcon />}
                                title="Downstream Services"
                                count={156}
                                warningCount={3}
                                progressPercent={98}
                                isHealthy={false}
                            />
                        </div>

                        {/* Row 3: Stats in one card */}
                        <Surface elevation="raised" style={{ padding: "16px 24px", borderRadius: "8px" }}>
                            <div style={{
                                display: "grid",
                                gridTemplateColumns: "1fr 1fr 1fr",
                                gap: "24px",
                            }}>
                                <StatItem icon={<ServicesIcon />} title="Healthy" count={163} />
                                <StatItem icon={<ServicesIcon />} title="Warning" count={8} />
                                <StatItem icon={<ServicesIcon />} title="Critical" count={4} />
                            </div>
                        </Surface>
                    </section>

                    {/* Ready-made dashboards */}
                    <section>
                        <Heading level={5} style={{ marginBottom: "16px" }}>Quick Links</Heading>

                        {/* Row 1: 3 cards */}
                        <div style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(3, 1fr)",
                            gap: "16px",
                            marginBottom: "16px",
                        }}>
                            <DashboardCard
                                icon={<NetworkIcon />}
                                title="Service Topology Explorer"
                                description="Visualize service dependencies and explore upstream/downstream connections."
                                to="/topology"
                            />
                            <DashboardCard
                                icon={<ResearchIcon />}
                                title="Custom DQL Query"
                                description="Run custom DQL queries to filter and analyze specific services."
                                to="/topology"
                            />
                            <DashboardCard
                                icon={<BarChartIcon />}
                                title="Service Dependencies"
                                description="View all services and their relationship patterns."
                                to="/topology"
                            />
                        </div>

                        {/* Row 2: 2 cards (explicit grid with 3 columns, only 2 items) */}
                        <div style={{
                            display: "grid",
                            gridTemplateColumns: "repeat(3, 1fr)",
                            gap: "16px",
                        }}>
                            <DashboardCard
                                icon={<ServicesIcon />}
                                title="Services Dashboard"
                                description="Access the built-in Dynatrace Services app."
                                to="/ui/apps/dynatrace.services"
                                external={true}
                            />
                            <DashboardCard
                                icon={<SettingIcon />}
                                title="Environment Settings"
                                description="Configure monitoring settings and detection rules."
                                to="/ui/settings"
                                external={true}
                            />
                        </div>
                    </section>
                </div>
            </div>

            {/* Sticky footer at bottom */}
            <footer style={{
                borderTop: "1px solid #e5e7eb",
                padding: "16px 32px",
                backgroundColor: "#fff",
                flexShrink: 0,
            }}>
                <div style={{
                    display: "grid",
                    gridTemplateColumns: "repeat(4, 1fr)",
                    gap: "32px",
                    maxWidth: "1200px",
                    margin: "0 auto",
                }}>
                    <div>
                        <Text style={{ fontWeight: 600, marginBottom: "4px", display: "block" }}>Documentation</Text>
                        <Flex alignItems="center" gap={4}>
                            <Text style={{ fontSize: "12px", color: "#6b7280" }}>Setup, guides, integrations, and references.</Text>
                            <ExternalLinkIcon size="small" />
                        </Flex>
                    </div>
                    <div>
                        <Text style={{ fontWeight: 600, marginBottom: "4px", display: "block" }}>Dynatrace University</Text>
                        <Flex alignItems="center" gap={4}>
                            <Text style={{ fontSize: "12px", color: "#6b7280" }}>Build your skills with training videos.</Text>
                            <ExternalLinkIcon size="small" />
                        </Flex>
                    </div>
                    <div>
                        <Text style={{ fontWeight: 600, marginBottom: "4px", display: "block" }}>News and blog</Text>
                        <Flex alignItems="center" gap={4}>
                            <Text style={{ fontSize: "12px", color: "#6b7280" }}>Latest product news, tips and tricks.</Text>
                            <ExternalLinkIcon size="small" />
                        </Flex>
                    </div>
                    <div>
                        <Text style={{ fontWeight: 600, marginBottom: "4px", display: "block" }}>Community</Text>
                        <Flex alignItems="center" gap={4}>
                            <Text style={{ fontSize: "12px", color: "#6b7280" }}>Find answers, ask questions, innovate.</Text>
                            <ExternalLinkIcon size="small" />
                        </Flex>
                    </div>
                </div>
            </footer>
        </div>
    );
};
