import { lazy, type ComponentType } from "react";
import { Button } from "./Button";
import { Message } from "./ui";

const loads: (() => Promise<unknown>)[] = [];

/**
 * A page (or a section of Settings) whose code is loaded when it is opened, not with the site: the first page shows sooner, and the
 * grid and the charts reach only who uses them. `lazyPage(() => import("./AreaPage"), "AreaPage")`, in a manifest.
 */
export function lazyPage<K extends string, P extends object>(load: () => Promise<Record<K, ComponentType<P>>>, name: K) {
  loads.push(load);
  return lazy<ComponentType<P>>(async () => {
    try {
      return { default: (await load())[name] };
    } catch {
      return { default: NotLoaded };
    }
  });
}

/** Loads the code of every page, one after the other: done once the first page is drawn, it makes opening the others wait for their data only. */
export async function loadAllPages() {
  for (const load of loads) await load().catch(() => undefined); // asked again when the page is opened
}

/** A new version of the site was put online and the code of the old one is gone, or there is no connection. */
function NotLoaded() {
  return (
    <Message>
      This page could not be loaded: the site may have been updated, or the connection is down.{" "}
      <Button variant="ghost" small onClick={() => window.location.reload()}>Reload</Button>
    </Message>
  );
}
