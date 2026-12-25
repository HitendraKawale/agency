import { Icon, type IconName } from "@/components/platform/icon";
import { StateNotice } from "@/components/platform/primitives";

/** Jobs, Checks and Analytics have no drawn fixtures: in development without a database they say so. */
export function NoDatabase({ title, icon }: { title: string; icon: IconName }) {
  return (
    <section className="pf-page" aria-label={title}>
      <header className="pf-head">
        <h1>{title}</h1>
      </header>
      <div className="pf-notice">
        <StateNotice lead={<Icon name={icon} />} title="No database here" body="Set DATABASE_URL to see what is stored." />
      </div>
    </section>
  );
}
