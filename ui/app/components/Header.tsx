import React from "react";
import { Link } from "react-router-dom";
import { Flex } from "@dynatrace/strato-components/layouts";
import { Heading } from "@dynatrace/strato-components/typography";

export const Header = () => {
  return (
    <Flex
      as="header"
      padding={16}
      gap={16}
      alignItems="center"
      style={{
        backgroundColor: '#14141a',
        color: '#fff',
        borderBottom: '1px solid #2d2d35'
      }}
    >
      <Heading level={3} style={{ margin: 0, color: '#fff' }}>
        Service Topology
      </Heading>
      <nav>
        <Link 
          to="/" 
          style={{ 
            color: '#1496ff', 
            textDecoration: 'none',
            padding: '8px 16px'
          }}
        >
          Home
        </Link>
      </nav>
    </Flex>
  );
};
