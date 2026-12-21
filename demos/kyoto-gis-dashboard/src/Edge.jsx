// The slow light that runs round the edge of a panel card. A ring-shaped window (the mask) stands still and the
// light behind it turns, so the graphics card moves it and the page does no work for it. Turning the angle of a
// gradient instead was redrawn by the page 30 times a second for every card: over half of the dashboard's idle work.
export default function Edge() { return <i className="edge" aria-hidden="true"><b /></i>; }
