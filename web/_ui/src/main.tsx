import { render } from "preact";
import { App } from "./app";
import "./style.css";
import { watchSystemTheme } from "./theme";

watchSystemTheme();

const root = document.getElementById("app");
if (root) render(<App />, root);
