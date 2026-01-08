import React from "react";
import { NavLink } from "react-router-dom";
import { AppHeader } from "@dynatrace/strato-components-preview/layouts";

export const Header = () => {
  return (
    <AppHeader style={{ padding: "8px 16px" }}>
      <AppHeader.Navigation>
        <AppHeader.Logo>Service Topology</AppHeader.Logo>
        <AppHeader.NavigationItem as={NavLink} to="/">
          Home
        </AppHeader.NavigationItem>
        <AppHeader.NavigationItem as={NavLink} to="/topology">
          Topology
        </AppHeader.NavigationItem>
      </AppHeader.Navigation>
    </AppHeader>
  );
};
