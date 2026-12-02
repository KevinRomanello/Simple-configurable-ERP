/**
 * Goes right under the title of a page whose choice (a year, a period) is being read: what comes after it is still the data of the
 * choice before, faded until the new ones are there, so that they are not taken for them. With the query's `keepPreviousData`.
 */
export const Stale = ({ when }: { when: boolean }) => (when ? <span className="stale-mark" role="status">Loading</span> : null);
