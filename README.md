# Service Topology Viewer

A Dynatrace App that visualizes service dependencies and topology using DQL queries and interactive ReactFlow diagrams.

![Dashboard](docs/dashboard.png)

## Features

### 🏠 Home Dashboard
- **Overview Section**: Service counts, connections, upstream/downstream statistics with visual health indicators
- **Quick Links**: Direct access to topology explorer, DQL queries, and Dynatrace services
- **Footer**: Links to documentation, Dynatrace University, news, and community

### 🔗 Topology Explorer
- **Interactive Service Graph**: Visualize service relationships with ReactFlow
- **Upstream/Downstream View**: See which services call your selected service and which services it calls
- **Click-to-Navigate**: Click any service node to open it in Dynatrace Services app
- **Service Selector**: Choose any service from the sidebar to explore its topology

## Technology Stack

- **Framework**: Dynatrace App Toolkit
- **UI Components**: Strato Design System (`@dynatrace/strato-components`)
- **Icons**: Strato Icons (`@dynatrace/strato-icons`)
- **Data Fetching**: DQL via `@dynatrace-sdk/client-query`
- **Navigation**: `@dynatrace-sdk/navigation` with Intent-based navigation
- **Graph Visualization**: ReactFlow

## Getting Started

### Prerequisites
- Node.js 18+
- npm or yarn
- Dynatrace environment with API access

### Installation

```bash
# Install dependencies
npm install

# Start development server
npm run start
# or
npx dt-app dev
```

### Deployment

```bash
# Build and deploy to Dynatrace
npm run deploy
```

## Available Scripts

| Command | Description |
|---------|-------------|
| `npm run start` | Run app in development mode |
| `npm run build` | Build for production |
| `npm run deploy` | Build and deploy to Dynatrace environment |
| `npm run uninstall` | Uninstall app from environment |
| `npm run update` | Update Dynatrace packages |

## Project Structure

```
Service_Topology/
├── ui/
│   └── app/
│       ├── App.tsx           # Main app with routing
│       └── pages/
│           ├── Dashboard.tsx # Home page with overview
│           └── Topology.tsx  # Service topology viewer
├── app.config.json           # App configuration
└── package.json
```

## DQL Queries Used

The app uses the following DQL queries to fetch service data:

```dql
-- Get all services
FETCH dt.entity.service | fields entity.name, id

-- Get upstream services (services calling the selected service)
FETCH dt.entity.service
| FILTER id == "SERVICE-XXX"
| EXPAND called_by = runs[dt.entity.service]
| FILTER isNotNull(called_by)
| fields entity.name, id, calls

-- Get downstream services (services called by the selected service)
FETCH dt.entity.service
| FILTER id == "SERVICE-XXX"
| EXPAND calls_to = calls[dt.entity.service]
| FILTER isNotNull(calls_to)
| fields entity.name, id, calls
```

## Learn More

- [Dynatrace Developer Portal](https://developer.dynatrace.com)
- [Strato Design System](https://developer.dynatrace.com/design)
- [DQL Documentation](https://docs.dynatrace.com/docs/platform/grail/dynatrace-query-language)
- [ReactFlow](https://reactflow.dev/)

## License

This project is licensed under the MIT License.
