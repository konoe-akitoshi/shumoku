/**
 * The types the Web UI's API client is built from: every route (`AppType`, for `hc`) and the
 * contract schemas that a route states only to the OpenAPI document, not to `hc`.
 */

import type { z } from '@hono/zod-openapi'
import type { PublicAlertSchema, PublicDashboardSchema } from '../modules/share/schemas.js'
import type {
  ResolvedRecordSchema,
  TopologyContextSchema,
  TopologyRenderSchema,
} from '../modules/topology-queries/schemas.js'

export type { AppType } from './document.js'

/** What the Server knows of each served element beyond the drawn graph (`/view`'s `record`). */
export type ResolvedRecord = z.output<typeof ResolvedRecordSchema>
/** `/topologies/{id}/render` once the drawing is baked. */
export type TopologyRender = z.output<typeof TopologyRenderSchema>
/** `/share/topologies/{token}`. */
export type SharedTopologyContext = z.output<typeof TopologyContextSchema>
/** `/share/dashboards/{token}`. */
export type PublicDashboard = z.output<typeof PublicDashboardSchema>
/** An item of `/share/dashboards/{token}/datasources/{id}/alerts`. */
export type PublicAlert = z.output<typeof PublicAlertSchema>
