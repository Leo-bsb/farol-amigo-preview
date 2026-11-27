import { createRoot } from "react-dom/client";
import { BrowserRouter, HashRouter } from "react-router-dom";
import App from "@/App";
import { StaticDemoBadge } from "@/components/StaticDemoBadge";
import { ToastProvider } from "@/components/Toast";
import "@/styles.css";

const container = document.getElementById("root");
if (!container) {
  throw new Error("Elemento #root não encontrado.");
}

const Router = import.meta.env.VITE_STATIC_DEMO === "1" ? HashRouter : BrowserRouter;

createRoot(container).render(
  <ToastProvider>
    <Router>
      <App />
    </Router>
    <StaticDemoBadge />
  </ToastProvider>,
);
