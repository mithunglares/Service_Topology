import React from "react";
import { Route, Routes } from "react-router-dom";
import { Flex } from "@dynatrace/strato-components/layouts";
import { Header } from "./components/Header";
import { Dashboard } from "./pages/Dashboard";
import { Topology } from "./pages/Topology";

export const App = () => {
  return (
    <Flex flexDirection="column" style={{ minHeight: '100vh' }}>
      <Header />
      <Flex flexItem flexGrow={1}>
        <Routes>
          <Route path="/" element={<Dashboard />} />
          <Route path="/topology" element={<Topology />} />
        </Routes>
      </Flex>
    </Flex>
  );
};
