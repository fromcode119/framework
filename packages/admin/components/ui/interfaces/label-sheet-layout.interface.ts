/** A sheet of labels: how many across and down, and each label's size in millimetres. */
export interface ILabelSheetLayout {
  columns: number;
  rows: number;
  widthMm: number;
  heightMm: number;
  /** Space above the first row, for papers whose labels do not start at the edge. */
  topMm?: number;
  /** Dashed cut lines around each label, for plain paper. On by default. */
  cutLines?: boolean;
  /** The paper's size; A4 (210 × 297) when not given. A label printer's roll is one label per page. */
  pageWidthMm?: number;
  pageHeightMm?: number;
  /** Space inside each label; 2 mm top and bottom, 3 mm left and right when not given. */
  paddingMm?: number;
  /**
   * How far this printer puts the print from where it was asked to, corrected: + moves right / down.
   * A label printer feeds every roll a little differently, so the shop sets it once per device.
   */
  offsetXMm?: number;
  offsetYMm?: number;
}
