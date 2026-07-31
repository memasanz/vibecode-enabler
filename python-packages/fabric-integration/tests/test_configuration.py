import unittest

from fabric_integration import (
    AgentEndpointConfig,
    AgentEndpointKind,
    AgentRequest,
    AuthMode,
    EmbedConfig,
    FabricIqItemType,
    MockFabricAgentProvider,
    PreviewFlags,
)
from fabric_integration.auth import MockTokenProvider

WORKSPACE = "11111111-1111-4111-8111-111111111111"
ITEM = "22222222-2222-4222-8222-222222222222"


class AgentConfigurationTests(unittest.TestCase):
    def test_delegated_data_agent_is_default(self):
        config = AgentEndpointConfig("https://api.fabric.microsoft.com/agent", WORKSPACE, ITEM)
        self.assertEqual(config.auth_mode, AuthMode.DELEGATED_USER)
        self.assertEqual(config.delegated_permissions, ("DataAgent.Execute.All",))
        self.assertTrue(config.token_request(user_assertion="obo").delegated)

    def test_service_principal_is_explicitly_preview_gated(self):
        with self.assertRaisesRegex(ValueError, "preview flag"):
            AgentEndpointConfig(
                "https://api.fabric.microsoft.com/agent",
                WORKSPACE,
                ITEM,
                auth_mode=AuthMode.SERVICE_PRINCIPAL,
            )
        config = AgentEndpointConfig(
            "https://api.fabric.microsoft.com/agent",
            WORKSPACE,
            ITEM,
            auth_mode=AuthMode.SERVICE_PRINCIPAL,
            preview=PreviewFlags(data_agent_service_principal=True),
        )
        self.assertFalse(config.token_request().delegated)

    def test_fabric_iq_requires_preview_and_rejects_app_only(self):
        with self.assertRaisesRegex(ValueError, "Fabric IQ is preview"):
            AgentEndpointConfig(
                "https://example.fabric.microsoft.com/mcp",
                WORKSPACE,
                ITEM,
                kind=AgentEndpointKind.FABRIC_IQ,
            )
        with self.assertRaisesRegex(ValueError, "delegated/OBO"):
            AgentEndpointConfig(
                "https://example.fabric.microsoft.com/mcp",
                WORKSPACE,
                ITEM,
                kind=AgentEndpointKind.FABRIC_IQ,
                auth_mode=AuthMode.SERVICE_PRINCIPAL,
                preview=PreviewFlags(fabric_iq=True, data_agent_service_principal=True),
            )

    def test_fabric_iq_permissions_follow_item_type(self):
        data_agent = AgentEndpointConfig(
            "https://example.fabric.microsoft.com/mcp",
            WORKSPACE,
            ITEM,
            kind=AgentEndpointKind.FABRIC_IQ,
            preview=PreviewFlags(fabric_iq=True),
        )
        ontology = AgentEndpointConfig(
            "https://example.fabric.microsoft.com/mcp",
            WORKSPACE,
            ITEM,
            kind=AgentEndpointKind.FABRIC_IQ,
            iq_item_type=FabricIqItemType.ONTOLOGY,
            preview=PreviewFlags(fabric_iq=True),
        )
        self.assertEqual(data_agent.delegated_permissions, ("DataAgent.Execute.All",))
        self.assertEqual(ontology.delegated_permissions, ("Item.Execute.All", "Item.Read.All"))

    def test_invalid_endpoint_and_ids_are_rejected(self):
        with self.assertRaises(ValueError):
            AgentEndpointConfig("http://api.fabric.microsoft.com/agent", WORKSPACE, ITEM)
        with self.assertRaises(ValueError):
            AgentEndpointConfig("https://api.fabric.microsoft.com/agent", "not-an-id", ITEM)
        with self.assertRaisesRegex(ValueError, "workspace ID"):
            AgentEndpointConfig(
                f"https://api.fabric.microsoft.com/v1/mcp/workspaces/{ITEM}/dataagents/{ITEM}/agent",
                WORKSPACE,
                ITEM,
            )

    def test_mock_adapter_performs_no_network_io(self):
        provider = MockFabricAgentProvider({"hello": "world"})
        tokens = MockTokenProvider()
        config = AgentEndpointConfig("https://api.fabric.microsoft.com/agent", WORKSPACE, ITEM)
        response = provider.invoke(config, AgentRequest("hello"), tokens)
        self.assertEqual(response.text, "world")
        self.assertIsNotNone(tokens.last_request)


class EmbedConfigurationTests(unittest.TestCase):
    def test_permissions_are_declared_and_discovery_is_optional(self):
        config = EmbedConfig(
            WORKSPACE,
            ITEM,
            discover_ids=True,
            preview=PreviewFlags(fabric_embed=True),
        )
        self.assertEqual(
            config.delegated_permissions,
            ("Fabric.Embed", "KQLDashboard.Read.All", "Workspace.Read.All"),
        )

    def test_embed_requires_preview_opt_in(self):
        with self.assertRaisesRegex(ValueError, "preview"):
            EmbedConfig(WORKSPACE, ITEM)


if __name__ == "__main__":
    unittest.main()
