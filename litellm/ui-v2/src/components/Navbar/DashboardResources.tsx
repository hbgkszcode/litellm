"use client";

import type { ParseKeys } from "i18next";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { BookOpen, Newspaper } from "lucide-react";
import { useDisableBlogPosts } from "@/app/(dashboard)/hooks/useDisableBlogPosts";
import { useBlogPosts } from "@/app/(dashboard)/hooks/blogPosts/useBlogPosts";
import { Button, buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cva.config";

type ResourceLink = { href: string; label: ParseKeys; Icon: typeof BookOpen };

const DOCS: readonly ResourceLink[] = [
  { href: "https://docs.litellm.ai/docs/", label: "shell.dashboardResources.links.docs", Icon: BookOpen },
];
const BLOG: ResourceLink = {
  href: "https://docs.litellm.ai/blog",
  label: "shell.dashboardResources.links.blog",
  Icon: Newspaper,
};

export function DashboardResources({ children }: { children?: ReactNode }) {
  const { t, i18n } = useTranslation();
  const hideBlog = useDisableBlogPosts();
  const { data, isPending, isError, refetch } = useBlogPosts();
  const links = hideBlog ? DOCS : [...DOCS, BLOG];
  return (
    <>
      {!hideBlog && (
        <section aria-label={t("shell.dashboardResources.latestPosts")} className="border-t border-border px-2 py-2">
          {isPending && (
            <p className="px-2 py-3 text-xs text-muted-foreground">{t("shell.dashboardResources.loadingPosts")}</p>
          )}
          {isError && (
            <Button variant="ghost" size="sm" onClick={() => void refetch()}>
              {t("shell.dashboardResources.retryPosts")}
            </Button>
          )}
          {data?.posts.slice(0, 3).map((post) => (
            <a
              key={post.url}
              href={post.url}
              target="_blank"
              rel="noopener noreferrer"
              className="flex items-baseline justify-between gap-4 rounded-md px-2 py-2 text-[13px] leading-5 hover:bg-muted focus-visible:outline-ring"
            >
              <span className="line-clamp-2">{post.title}</span>
              <time dateTime={post.date} className="shrink-0 text-[11px] text-muted-foreground">
                {new Date(`${post.date}T00:00:00`).toLocaleDateString(i18n.language, {
                  month: "short",
                  day: "numeric",
                })}
              </time>
            </a>
          ))}
        </section>
      )}
      <div className="sticky bottom-0 border-t border-border bg-popover p-2">
        <nav aria-label={t("shell.dashboardResources.helpAndResources")} className="grid grid-cols-2 gap-1">
          {links.map(({ href, label, Icon }) => (
            <a
              key={label}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className={cn(
                buttonVariants({ variant: "ghost", size: "sm" }),
                "justify-start gap-2 text-xs font-normal text-muted-foreground",
              )}
            >
              <Icon />
              {t(label)}
            </a>
          ))}
        </nav>
        {children}
      </div>
    </>
  );
}
