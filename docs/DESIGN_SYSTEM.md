# Catalogue Studio design system — incremental foundation

Status: Dashboard density pilot implemented and verified locally; not deployed. Source of truth is React, TypeScript and CSS in Git. No proprietary design-tool dependency, new packages, schema or API changes.

## Design rules
- Calm indigo/cool-slate workspace; retain semantic action, pending, missing and success tokens. Existing --primary, --surface, --ink and --status-* variables remain authoritative. Shared geometry in src/styles/tokens.css: 12px panel radius/gap, 8px control radius, 14px panel padding, 44px touch target, subtle border and shadow.
- Prefer compact actionable summaries, readable plain-English labels, icon plus text, explicit confirmation for writes and preserved keyboard focus. Keep every existing workflow, data contract and owner boundary.
- Use responsive grids rather than fixed widths. Verify 1366x900 and 390x844, keyboard, touch and reduced motion. Do not hide required functionality for visual simplicity.

## First implementation
src/styles/dashboard.css layers narrowly scoped pilot presentation over the legacy stylesheet; consolidate old dashboard rules when expanding this design system. Keep existing SmartDashboard callbacks, filters, buyer readiness definition, layout ordering/stack/minimize controls, note docking/drag/pin, and recent additions (saved order, not timestamps). Smaller metrics and heading, three-column desktop quick actions, unequal columns without stretched blank readiness panel, consistent recent-additions disclosure, work queue focus/scroll shortcut. No changed data or save behavior.

## Validation on Dell
Node 24.16.0; strict TypeScript, Vite and hosted OCR bundle PASS; 154/154 unit tests; 9/9 focused existing browser tests (onboarding, customer recovery/sharing, organization, dashboard, desktop/mobile axe-core checks) PASS. Additional dashboard assertions PASS: empty work queue fits first 1366x900 viewport; all six metrics above bottom navigation at 390x844; keyboard/touch jump focuses work queue and retains filter. Before/after desktop and mobile screenshots reviewed; synthetic fixture only. Screenshots in 02-QA-Evidence/20261205-dashboard-design-pilot; baseline in Design-Tools/OpenDesign-Pilot/baseline. No live-owner acceptance or production changes.

## Next
Expand tokens to shared buttons, forms, panels and workspace navigation incrementally. Consolidate legacy CSS by feature, then product list/entry, customer buying list and Send; audit each existing screen/dialog. Configurable app/business name, logo and colors require scoped branding design and preservation of historical quote/share snapshots. Preserve existing save confirmation and all real data flows. No release until owner approval.

OpenDesign optional pilot paused: verified v0.27.3 installer retained, unsigned and no successful installation. Exact Windows runtime uses danger-full-access and approvalPolicy never; separate folder is not a sandbox. Do not run integrated Codex without demonstrable isolation. Use existing local React workflow; no new costs or unrestricted agents.
