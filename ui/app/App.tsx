import React from "react";
import { Route, Routes } from "react-router-dom";
import { Flex } from "@dynatrace/strato-components/layouts";
import { Header } from "./components/Header";
import { Home } from "./pages/Home";

export const App = () => {
  return (
    <Flex flexDirection="column" style={{ minHeight: '100vh' }}>
      <Header />
      <Flex flexItem flexGrow={1}>
        <Routes>
          <Route path="/" element={<Home />} />
        </Routes>
      </Flex>
    </Flex>
  );
};
