import { render } from "preact";
// Self-hosted Roboto for the "[citation needed] project" branding, plus a serif
// for the headline. The OG page is a dev-only tool (not part of the deployed
// build), rendered once by scripts/og.mjs and screenshotted to public/og-image.png.
import "@fontsource/libre-franklin/400.css";
import "@fontsource/libre-franklin/500.css";
import "@fontsource/libre-franklin/600.css";
import "@fontsource/libre-franklin/700.css";
import "@fontsource/roboto/400.css";
import "@fontsource/roboto/500.css";
import "@fontsource/roboto/700.css";
import "@fontsource/newsreader/600.css";
import "../index.css";
import "../app.css";
import "./og.css";
import { OgApp } from "./OgApp";

render(<OgApp />, document.getElementById("og")!);
