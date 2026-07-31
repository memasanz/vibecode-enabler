import unittest

from fabric_integration import EntryPoint, PreviewFlags, WorkloadManifest


class WorkloadManifestTests(unittest.TestCase):
    def test_valid_local_manifest_contract(self):
        manifest = WorkloadManifest(
            workload_name="Contoso.VibeCode",
            version="0.1.0",
            frontend_app_id="33333333-3333-4333-8333-333333333333",
            frontend_url="http://localhost:3000",
            entry_points=(EntryPoint("home", "/", "VibeCode"),),
            required_permissions=("Fabric.Workload.ReadWrite.All",),
            preview=PreviewFlags(extensibility_toolkit=True),
        )
        self.assertEqual(manifest.entry_points[0].route, "/")

    def test_duplicate_entry_points_are_rejected(self):
        with self.assertRaisesRegex(ValueError, "unique"):
            WorkloadManifest(
                workload_name="Contoso.VibeCode",
                version="0.1.0",
                frontend_app_id="33333333-3333-4333-8333-333333333333",
                frontend_url="https://fabric.contoso.com",
                entry_points=(
                    EntryPoint("home", "/", "One"),
                    EntryPoint("home", "/two", "Two"),
                ),
                preview=PreviewFlags(extensibility_toolkit=True),
            )


if __name__ == "__main__":
    unittest.main()
