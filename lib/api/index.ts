import * as endpoints from "./endpoints";

/** `api.events.list()`, `api.orders.create()`… — every Nest endpoint, grouped by tag. */
export const api = endpoints;

export * from "./client";
export { uploadFile, type EventAccess, type EventListQuery, type HostTab, type TaxonomyKind } from "./endpoints";
export type * as Dto from "./types";
