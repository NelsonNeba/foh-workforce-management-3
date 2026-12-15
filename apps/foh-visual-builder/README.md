# FOH Visual Builder

A separate internal Zite app that connects to D3 FOH Roster through the shared workspace database.

## First editing surface

- The Day Board canvas previews phone, tablet and desktop widths.
- Managers can drag sections to reorder them, or use the accessible up/down controls.
- Saving writes a validated layout record to the shared Visual Layouts table. The D3 FOH Day Board reads that order; roster records and operational permissions are unchanged.
- The first release edits the arrangement of supported Day Board sections. It does not generate arbitrary screens or rewrite source code. New components and pages must first be added to the supported visual catalog in the Zite app source.
- The canvas uses example content to show structure. Live staffing values continue to come from D3 FOH.

## Access

The app is internal to the workspace. Its endpoints also check the D3 FOH App Admins allowlist before reading or saving a layout. Add managers to the builder app's Zite access list as well as the D3 FOH allowlist.

## Integration

Both apps share the `Visual Layouts` table. D3 FOH fetches the saved order when the Day Board opens or regains focus. Once the connected D3 FOH build is published, subsequent builder saves affect the live Day Board without another code deployment.
