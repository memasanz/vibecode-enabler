import type { AccessibleTableData } from "./types.js";
import { formatTableValue } from "./safety.js";

export interface AccessibleDataTableProps {
  readonly data: AccessibleTableData;
  readonly visuallyHidden?: boolean;
}

const hiddenStyle = {
  border: 0,
  clip: "rect(0 0 0 0)",
  clipPath: "inset(50%)",
  height: "1px",
  margin: "-1px",
  overflow: "hidden",
  padding: 0,
  position: "absolute",
  whiteSpace: "nowrap",
  width: "1px",
} as const;

export function AccessibleDataTable({
  data,
  visuallyHidden = false,
}: AccessibleDataTableProps) {
  return (
    <div style={visuallyHidden ? hiddenStyle : undefined}>
      <table>
        <caption>{data.caption}</caption>
        <thead>
          <tr>
            {data.columns.map((column) => <th key={column} scope="col">{column}</th>)}
          </tr>
        </thead>
        <tbody>
          {data.rows.map((row, rowIndex) => (
            <tr key={rowIndex}>
              {row.map((value, columnIndex) => (
                columnIndex === 0
                  ? <th key={columnIndex} scope="row">{formatTableValue(value)}</th>
                  : <td key={columnIndex}>{formatTableValue(value)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
