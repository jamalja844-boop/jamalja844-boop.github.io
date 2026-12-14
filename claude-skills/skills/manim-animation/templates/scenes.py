"""
Manim Community-scènes (geen LaTeX nodig): infographic, stroomdiagram en meertalige titel.

Renderen (vanuit deze map, met de venv waarin manim staat):
  manim -qm scenes.py Infographic          # 720p30 (snel testen)
  manim -qh scenes.py Infographic          # 1080p60
  manim -qk scenes.py Infographic          # 4K60
  manim -qh -r 1080,1920 scenes.py Flowchart   # verticaal 9:16
  manim -qh --format=webm -t scenes.py MultilingualTitle   # transparant
"""
from manim import (BLACK, DOWN, GREY_B, LEFT, RIGHT, UP, WHITE, Arrow, Create, FadeIn, FadeOut, GrowArrow,
                   GrowFromEdge, Indicate, LaggedStart, Line, ManimColor, Rectangle, ReplacementTransform,
                   RoundedRectangle, Scene, Text, VGroup, Write, config)

INK = WHITE
ACCENT = ManimColor("#FF5A36")
BLUE = ManimColor("#2F6BFF")
GREEN = ManimColor("#06D6A0")
FONT = "Noto Sans"  # Pango-font; installeer Noto voor Arabisch/Turks/Pools


class Infographic(Scene):
    """Geanimeerde staafgrafiek met titel en markering (zonder LaTeX: alleen Text/Rectangle)."""

    def construct(self):
        self.camera.background_color = ManimColor("#0E0F14")
        data = [("Q1", 12), ("Q2", 18), ("Q3", 25), ("Q4", 37)]
        title = Text("Omzetgroei per kwartaal", font=FONT, weight="BOLD", color=INK).scale(0.8).to_edge(UP)
        base = Line(LEFT * 4.5, RIGHT * 4.5, color=GREY_B).shift(DOWN * 2.6)
        scale = 3.8 / max(v for _, v in data)
        bars, names, vals = VGroup(), VGroup(), VGroup()
        for i, (name, v) in enumerate(data):
            x = -3.3 + i * 2.2
            bar = Rectangle(width=1.4, height=v * scale, fill_color=ACCENT if i == len(data) - 1 else BLUE,
                            fill_opacity=1, stroke_width=0)
            bar.move_to([x, base.get_y() + v * scale / 2, 0])
            bars.add(bar)
            names.add(Text(name, font=FONT, color=INK).scale(0.5).next_to(bar, DOWN, buff=0.25))
            vals.add(Text(f"{v}k", font=FONT, color=INK).scale(0.5).next_to(bar, UP, buff=0.15))
        self.play(Write(title), run_time=1)
        self.play(Create(base), FadeIn(names), run_time=0.8)
        self.play(LaggedStart(*[GrowFromEdge(b, DOWN) for b in bars], lag_ratio=0.25), run_time=1.6)
        self.play(FadeIn(vals, shift=UP * 0.2))
        self.play(Indicate(bars[-1], color=ACCENT, scale_factor=1.06))
        note = Text("+48% in Q4", font=FONT, weight="BOLD", color=ACCENT).scale(0.6).next_to(vals[-1], UP, buff=0.3)
        self.play(FadeIn(note, shift=DOWN * 0.2))
        self.wait(1)


class Flowchart(Scene):
    """Stroomdiagram: stappen verschijnen en worden met pijlen verbonden."""

    def construct(self):
        self.camera.background_color = ManimColor("#0E0F14")
        names = ["Aanvraag", "Analyse", "Ontwerp", "Oplevering"]
        colors = [ACCENT, BLUE, GREEN, ACCENT]
        boxes = VGroup(*[
            VGroup(RoundedRectangle(corner_radius=0.2, width=2.8, height=1.2, fill_color=c, fill_opacity=1, stroke_width=0),
                   Text(n, font=FONT, weight="BOLD", color=BLACK).scale(0.5))
            for n, c in zip(names, colors)
        ]).arrange(RIGHT, buff=0.8)
        if config.frame_width < config.frame_height:  # verticaal formaat
            boxes.arrange(DOWN, buff=0.8)
        arrows = VGroup(*[Arrow(a.get_critical_point(RIGHT if config.frame_width >= config.frame_height else DOWN),
                                b.get_critical_point(LEFT if config.frame_width >= config.frame_height else UP),
                                buff=0.1, color=INK) for a, b in zip(boxes[:-1], boxes[1:])])
        for i, box in enumerate(boxes):
            self.play(FadeIn(box, scale=0.6), run_time=0.5)
            if i < len(arrows):
                self.play(GrowArrow(arrows[i]), run_time=0.4)
        self.play(Indicate(boxes[-1]))
        self.wait(1)


class MultilingualTitle(Scene):
    """Dezelfde boodschap in vijf talen (Pango vormt Arabisch correct van rechts naar links)."""

    def construct(self):
        self.camera.background_color = ManimColor("#0E0F14")
        lines = ["Welkom", "Welcome", "مرحبا", "Witamy", "Hoş geldiniz"]
        current = Text(lines[0], font=FONT, weight="BOLD", color=INK).scale(1.4)
        self.play(Write(current))
        for l in lines[1:]:
            nxt = Text(l, font=FONT, weight="BOLD", color=INK).scale(1.4)
            self.play(ReplacementTransform(current, nxt), run_time=0.8)
            current = nxt
            self.wait(0.3)
        self.play(FadeOut(current))
