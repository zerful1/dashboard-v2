/** A timestamptz selected as the text its Date becomes in JSON. ORDER BY must name the table, or it sorts by this text, to the millisecond. */
export const isoText = (column: string, name = column) => `to_char(${column} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS ${name}`;
