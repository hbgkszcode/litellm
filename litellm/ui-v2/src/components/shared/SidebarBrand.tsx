"use client";

import { useTranslation } from "react-i18next";
import { useState } from "react";
import Link from "next/link";
import { PanelLeftClose, PanelLeftOpen } from "lucide-react";
import { useTheme } from "@/contexts/ThemeContext";
import { Button } from "@/components/ui/button";
import { SidebarHeader, useSidebar } from "@/components/ui/sidebar";
import { uiHref } from "@/utils/uiHref";
import { cn } from "@/lib/cva.config";
import { productNames } from "@/i18n/untranslated/productNames";

const LOGO_CLASS_NAME =
  "h-5 w-auto max-w-[150px] object-contain group-data-[collapsible=icon]:h-6 group-data-[collapsible=icon]:w-6";

export function PlatformBrand({ collapsed = false }: { collapsed?: boolean }) {
  const { logoUrl, logoUrlDark } = useTheme();
  const [erroredDarkLogo, setErroredDarkLogo] = useState<string | null>(null);
  const darkLogo = logoUrlDark === erroredDarkLogo ? null : logoUrlDark;
  const name = productNames.platform;
  const label = <span className="truncate text-base font-semibold">{collapsed ? name.slice(0, 1) : name}</span>;

  if (!logoUrl && !darkLogo) return label;

  return (
    <>
      {logoUrl ? (
        <img src={logoUrl} alt={name} className={cn(LOGO_CLASS_NAME, "dark:hidden")} />
      ) : (
        <span className="dark:hidden">{label}</span>
      )}
      <img
        src={darkLogo || logoUrl || undefined}
        alt=""
        aria-hidden
        onError={() => setErroredDarkLogo(logoUrlDark)}
        className={cn(LOGO_CLASS_NAME, "hidden dark:block")}
      />
    </>
  );
}

export function SidebarBrand({ homeHref = uiHref(""), homeLabel }: { homeHref?: string; homeLabel: string }) {
  const { t } = useTranslation();
  const { state, isMobile, toggleSidebar, setOpenMobile } = useSidebar();
  const collapsed = state === "collapsed" && !isMobile;
  return (
    <SidebarHeader className="h-14 flex-none border-b border-border p-3 group-data-[collapsible=icon]:h-auto group-data-[collapsible=icon]:py-2">
      <div className="flex items-center justify-between gap-2 group-data-[collapsible=icon]:flex-col group-data-[collapsible=icon]:gap-1">
        <Link
          href={homeHref}
          onClick={() => setOpenMobile(false)}
          className="flex min-w-0 items-center"
          aria-label={homeLabel}
        >
          <PlatformBrand collapsed={collapsed} />
        </Link>
        <Button
          variant="ghost"
          size="icon-sm"
          onClick={toggleSidebar}
          aria-expanded={!collapsed}
          aria-label={collapsed ? t("shell.navbar.expandSidebar") : t("shell.navbar.collapseSidebar")}
          className="flex-none text-muted-foreground group-data-[collapsible=icon]:size-9"
        >
          {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
        </Button>
      </div>
    </SidebarHeader>
  );
}
