import { makeScene2D, Txt, Rect, Line, Circle, Layout } from "@motion-canvas/2d";
import { all, createRef, createRefArray, easeInOutCubic, easeOutBack, sequence, waitFor, chain } from "@motion-canvas/core";

// Uitlegvideo: titel -> drie stappen -> staafdiagram -> conclusie
export default makeScene2D(function* (view) {
  const ink = "#f4f1ea", accent = "#ff5a36", blue = "#2f6bff", green = "#06d6a0";
  const title = createRef<Txt>();
  const steps = createRefArray<Rect>();
  const arrows = createRefArray<Line>();
  const bars = createRefArray<Rect>();
  const values = [0.35, 0.6, 0.9];
  const labels = ["Idee", "Ontwerp", "Lancering"];

  view.add(<Txt ref={title} text="Hoe wij werken" fontSize={110} fontWeight={800} fill={ink} y={-380} opacity={0} fontFamily="Inter, Noto Sans, sans-serif" />);
  view.add(
    <Layout direction="row" gap={140} layout y={-60}>
      {labels.map((l, i) => (
        <Rect ref={steps} width={360} height={200} radius={28} fill={[accent, blue, green][i]} scale={0} justifyContent="center" alignItems="center">
          <Txt text={`${i + 1}. ${l}`} fontSize={54} fontWeight={700} fill="#111" fontFamily="Inter, Noto Sans, sans-serif" />
        </Rect>
      ))}
    </Layout>,
  );
  [-250, 250].forEach((x) => view.add(<Line ref={arrows} points={[[x - 60, -60], [x + 60, -60]]} stroke={ink} lineWidth={10} endArrow end={0} />));
  view.add(
    <Layout direction="row" gap={80} alignItems="end" layout y={330} height={300}>
      {values.map((v, i) => <Rect ref={bars} width={140} height={0} radius={[16, 16, 0, 0]} fill={[accent, blue, green][i]} />)}
    </Layout>,
  );
  const dot = createRef<Circle>();
  view.add(<Circle ref={dot} size={0} fill={accent} x={220} y={470} />);

  yield* title().opacity(1, 0.6);
  yield* title().position.y(-420, 0.6, easeInOutCubic);
  yield* sequence(0.35, ...steps.map((s) => s.scale(1, 0.6, easeOutBack)));
  yield* sequence(0.2, ...arrows.map((a) => a.end(1, 0.4)));
  yield* sequence(0.2, ...bars.map((b, i) => b.height(300 * values[i], 0.8, easeInOutCubic)));
  yield* chain(dot().size(60, 0.3, easeOutBack), all(dot().position.y(170, 0.6, easeInOutCubic)));
  yield* waitFor(1);
  yield* all(...steps.map((s) => s.opacity(0, 0.5)), ...bars.map((b) => b.opacity(0, 0.5)), ...arrows.map((a) => a.opacity(0, 0.5)), dot().opacity(0, 0.5));
  yield* title().text("Klaar om te groeien?", 0.8);
  yield* title().position.y(0, 0.8, easeInOutCubic);
  yield* waitFor(0.8);
});
