// Where the flat bars are, so the 3D ones can stand in the same place. Measured rather
// than assumed: the sizes belong to index.css and change with the screen.

// Free room around the bar area, for the depth above and to the right of it.
const MARGIN = { rows: { x: 8, y: 20 }, columns: { x: 20, y: 4 } };

const ROW_THICKNESS = 0.6;
const MAX_ROW_THICKNESS = 22;

// -> frame: the canvas box, in px from the stage's top left
//    layout: the bars, in px from the canvas's top left (see createBarScene)
export function measureLayout(stage, spec) {
  const rows = spec.orientation === 'rows';
  const margin = MARGIN[spec.orientation];
  const bars = [...stage.querySelectorAll('[data-bar-id]')];
  const boxes = bars.map((bar) => bar.closest(rows ? '.hbar' : '.vbar-group').getBoundingClientRect());
  const areas = bars.map((bar) => bar.parentElement.getBoundingClientRect());

  // Rows share one scale, so they also share one start and one end.
  const left = (rows ? Math.max : Math.min)(...areas.map((area) => area.left));
  const right = (rows ? Math.min : Math.max)(...areas.map((area) => area.right));
  const top = Math.min(...(rows ? boxes : areas).map((area) => area.top));
  const bottom = Math.max(...(rows ? boxes : areas).map((area) => area.bottom));

  const origin = stage.getBoundingClientRect();
  const canvas = { left: left - margin.x, top: top - margin.y };
  const width = right - left + 2 * margin.x;
  const height = bottom - top + 2 * margin.y;

  return {
    frame: { left: canvas.left - origin.left, top: canvas.top - origin.top, width, height },
    layout: {
      width,
      height,
      plot: { left: margin.x, top: margin.y, width: right - left, height: bottom - top },
      slots: bars.map((bar, i) => {
        const own = bar.getBoundingClientRect();
        return rows
          ? {
              id: bar.dataset.barId,
              center: boxes[i].top + boxes[i].height / 2 - canvas.top,
              thickness: Math.min(MAX_ROW_THICKNESS, ROW_THICKNESS * boxes[i].height),
            }
          : { id: bar.dataset.barId, center: own.left + own.width / 2 - canvas.left, thickness: own.width };
      }),
    },
  };
}
