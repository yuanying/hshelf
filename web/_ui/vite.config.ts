import { defineConfig } from "vite";
import { fakeLibrary } from "./dev/fake-library.ts";

export default defineConfig(({ command, mode }) => ({
  plugins: command === "serve" && mode === "fake-library" ? [fakeLibrary()] : [],
}));
