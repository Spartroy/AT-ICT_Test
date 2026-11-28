# Findings (before changes)

- **Framework**: Create React App 5 (React 18, react-router 6), not Next.js. Build: `npm run build` (client). Static files live in `client/public`.
- **Styling**: Tailwind 3 (config maps to CSS variables) plus ~300 KB of hand-written CSS in `client/src/styles` (`generated/site.css` for the public site, `generated/portal.css`, `student-extra.css`, `teacher-extra.css`, `portal-extra.css`, `guide.css`, `quizgen.css`, `skilltree.css` ...). Tokens: `styles/tokens.css`; light theme: `styles/theme-light.css` (`data-theme="light"`).
- **Fonts before**: Jumper and Absans from `src/assets/fonts`, Poppins and Cairo from Google Fonts in `index.html`.
- **Roles**: `TeacherPortal`, `StudentPortal`, `ParentPortal` (+ `AssistantDashboard`) in `src/Pages`, each behind `ProtectedRoute`. Login/register are a modal (`components/auth`) rendered over the home page by `AuthPage`.
- **Already redesigned**: the site had a crimson/dark "v2" redesign (`/design`). Colours were already close to the brand (`#CA133E` vs `#C8103E`).
- **Not the brief's assumptions**: the site has a light/dark theme toggle, an RTL/Arabic switch (`i18n`), a teacher-controlled Fees section, free sample lessons, and a section "Results" with numbers. See `open-questions.md`.
