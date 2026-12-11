# Design Direction: Temenin Web Application

## Context

Temenin has public service discovery and customer sign-in, admin catalog and order tools, and a partner accounting report. Customers use email OTP; admins use their separate password session. The current routes and integrations are described in `README.md` and implemented under `src/pages/`.

## Design intent

Help visitors understand the service and find available partners; help customers complete the existing OTP flow; help admins and partners scan their work and report data. The redesign changes presentation and responsive layout only. Existing routes, API contracts, validation, sessions, and data ownership stay authoritative.

## Users and needs

- Visitors and customers need to find service information and access their existing account or order paths. Source: `src/pages/index.astro`, `src/pages/login.astro`; no user research was supplied.
- Admins need to manage categories, partners, orders, and accounting data. Source: `src/pages/admin/` and `README.md`.
- Partners need to read their own accounting report and recover when it is unavailable. Source: `src/pages/mitra/laporan.astro` and `src/components/AccountingReport.astro`.

## Jobs to be done

- Browse the real public service and partner data, or understand why an empty state is shown.
- Sign in or register through the existing email OTP flow.
- Reach the relevant admin task, review data, and submit existing forms.
- Review the partner report or use its existing recovery message.

## Design principles

- Clear task hierarchy over decorative emphasis: primary actions and page titles should be easy to scan.
- Consistent controls over one-off styling: reuse the installed shadcn-vue components and semantic tokens.
- Responsive behavior over a fixed device frame: preserve mobile navigation while using available desktop space.
- Honest data over sample metrics: show live API data and explicit empty or error states; do not add mock records.
- Accessible targets over compact controls: retain visible focus and touch-sized actions.

## Evidence

- User brief, 2026-12-10: asks for a minimal, premium, responsive interface, light and dark themes, shadcn-vue, and preservation of existing functionality. Strength: strong for design intent.
- `README.md`: documents the product roles, OTP and admin authentication, current integration boundaries, and empty-state policy. Strength: strong for product constraints.
- `src/layouts/CustomerShell.astro`, `src/layouts/AdminShell.astro`, `src/styles/global.css`, and `src/styles/admin.css`: observed navigation, components, visual language, and current responsive patterns. Strength: thin; source review only, not user research.
- No user studies, analytics, or browser-rendered reference captures were available for this implementation.

## Interaction patterns

- Customer pages keep the existing routes and OTP state transitions. The responsive shell uses bottom navigation on narrow screens and the existing header on wider screens.
- Admin pages keep the existing sidebar and page actions; tables remain inside their own scroll containers where needed.
- Async actions keep their existing loading, success, error, and retry behavior. Destructive actions retain their existing confirmation pattern.
- Theme selection defaults to the system preference and persists locally after the user changes it.

## Visual and motion language

```text
direction:
  status: user-directed; implementation builds on the observed Temenin interface
  source: user brief (2026-12-10), README.md, src/styles/global.css, src/layouts/CustomerShell.astro, src/layouts/AdminShell.astro
  character: calm, clear, premium, minimal
  philosophy: functional minimalism; whitespace and hierarchy support task completion
  grounding: the existing Temenin service and operations interface; no added visual metaphor
  layout: responsive content shell; mobile customer navigation; admin sidebar and breadcrumb header
  color: semantic neutral surfaces with the existing restrained blue primary; light and dark values in src/styles/global.css
  type: Plus Jakarta Sans with system fallback; semantic type scale in src/styles/global.css, with homepage H1 22–24 px, H2 18 px, H3/body 15 px, and caption 13 px in src/pages/index.astro
  spacing: Tailwind's default 4 px scale for utility-based controls; existing responsive page gutters and section gaps remain page-specific
  shape: shared radius tokens; medium radius for controls and content groups
  icons: existing outline SVGs and Lucide-based shadcn-vue components; icons remain paired with labels unless their action has an accessible name
  motion: short interaction feedback; reduced-motion preference is honored in src/styles/global.css
  avoid: excessive gradients, shadows, nested cards, invented metrics, and decorative motion
```

The existing heart mark and hero artwork remain part of the current brand presentation; no new visual assets were added.

## Components

Use the installed shadcn-vue components in `src/components/ui/`: Button, Input, Dialog, AlertDialog, Sheet, Sidebar, Table, Separator, Skeleton, and Tooltip. Customer and admin actions use the shared Button variants. The project has no Card component; use the existing semantic page markup and shared tokens instead of creating a near-duplicate wrapper.

## Voice and tone

Use concise Bahasa Indonesia, direct action labels, and neutral feedback. Keep the product's existing terms and distinguish loading, success, unavailable, and error states in text.

## Business rules

### Decided

- Preserve existing APIs, routes, role checks, sessions, validation, and user workflows. Source: user brief, 2026-12-10.
- Keep customer and admin authentication separate. Source: `README.md`.
- Do not show production UI with static account, service, order, payment, or interaction records. Source: `AGENTS.md` and `README.md`.

### Not decided

- No new prices, fees, deadlines, eligibility rules, or product behavior were introduced by this redesign.

## How we evaluate

- The same primary action remains available and keeps its original behavior on every route.
- Shared controls use the installed shadcn-vue components and semantic color and type tokens.
- Customer, admin, and partner pages adapt to narrow and wide layouts without changing the underlying task.
- Empty, loading, unavailable, and error states remain tied to real data and existing endpoints.
- Run `npm test` and `npm run build`; browser and viewport checks require an available browser runtime.

## Assumptions and open questions

- Existing routes and product behavior are the source of truth; no new capability is implied by the visual direction.
- The smallest supported web width is 320 CSS px, based on the existing page minimum width.
- No user research was supplied. Browser review at 320, 390, and 1280 px and keyboard review remain to be completed in a browser-capable environment.

## Rationale

- Responsive customer content replaces the fixed phone frame because the brief requires desktop, tablet, and mobile layouts; cost: page content needs viewport review.
- Mobile bottom navigation stays because it already exposes the customer destinations; cost: it reserves vertical space on narrow screens.
- Admin sidebar and breadcrumb hierarchy stay because they orient existing operational tasks; cost: wide tables still need local scrolling.
- Semantic light and dark tokens replace page-specific color values because one palette must work across customer and admin surfaces; contrast still needs rendered verification.
- Existing shadcn-vue buttons replace hand-styled actions because the project already owns the component; cost: page-specific button styling is reduced.

## Decision receipt — Responsive shell

- Decision: use a full-width responsive customer shell with mobile bottom navigation, while keeping the admin sidebar pattern.
- Options: keep the fixed phone frame, or adapt the current shell to the available viewport.
- Evidence: the user explicitly requires desktop, tablet, and mobile; existing navigation and route behavior were read from source. Strength: thin.
- Trade-off: desktop gains room for service and order content; mobile keeps a compact navigation bar and less vertical space.
- Test: render the customer and admin pages at 320, 390, and 1280 px, then check navigation, tables, forms, and focus order. Not run here because no browser runtime is available.
