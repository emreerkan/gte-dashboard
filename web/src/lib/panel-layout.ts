/**
 * Panel cards with a status box (CardAction): on a narrow card (mobile, or a narrow column beside
 * the sidebar) the header is one column, so the description uses the full width and the status box
 * goes below it. From 36rem of card width, the status box sits at the top right again.
 */
export const PANEL_CARD = '@container/card'
export const PANEL_HEADER = 'flex flex-col @xl/card:grid'
/** A list row: the row's own buttons go below its content on a narrow card, and to the right from 36rem. */
export const ROW_BODY = 'flex min-w-0 flex-1 flex-col gap-2 @xl/card:flex-row @xl/card:items-start @xl/card:gap-3'
export const ROW_ACTIONS = 'flex flex-wrap items-center gap-1.5 @xl/card:shrink-0 @xl/card:flex-col @xl/card:items-end'
