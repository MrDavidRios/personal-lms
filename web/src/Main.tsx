import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "next-themes";
import { BrowserRouter } from "react-router";
import { Toaster } from "@/components/ui/Sonner";
import { SessionProvider } from "@/SessionProvider";
import App from "./App";
import "./index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <ThemeProvider
      attribute="class"
      defaultTheme="system"
      enableSystem
      storageKey="lms.theme"
      disableTransitionOnChange
    >
      <BrowserRouter>
        <SessionProvider>
          <App />
          <Toaster />
        </SessionProvider>
      </BrowserRouter>
    </ThemeProvider>
  </StrictMode>,
);
