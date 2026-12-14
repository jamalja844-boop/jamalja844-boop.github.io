import React from "react";
import { Composition, type CalculateMetadataFunction } from "remotion";
import { PhotoPromo, type PromoProps } from "./PhotoPromo";
import { LogoReveal } from "./LogoReveal";

const FPS = 30;
const defaults: PromoProps = {
  images: ["photo1.jpg", "photo2.jpg", "photo3.jpg", "photo4.jpg"],
  eyebrow: "Nieuw binnen",
  headline: "Ontworpen om op te vallen",
  cta: "Bestel nu op voorbeeld.nl",
  brandColor: "#ffb347",
  durationInSeconds: 15,
  music: null,
  voiceover: null,
  captions: [],
};

// Duur volgt uit de props: 15 s tot 15 min (900 s)
const metadata: CalculateMetadataFunction<PromoProps> = ({ props }) => {
  const secs = Math.min(900, Math.max(5, props.durationInSeconds));
  return { durationInFrames: Math.round(secs * FPS) };
};

const formats = [
  { id: "PhotoPromo-16x9", width: 1920, height: 1080 },
  { id: "PhotoPromo-9x16", width: 1080, height: 1920 },
  { id: "PhotoPromo-1x1", width: 1080, height: 1080 },
];

export const RemotionRoot: React.FC = () => (
  <>
    {formats.map((f) => (
      <Composition key={f.id} id={f.id} component={PhotoPromo} fps={FPS} width={f.width} height={f.height}
        durationInFrames={15 * FPS} defaultProps={defaults} calculateMetadata={metadata} />
    ))}
    <Composition id="LogoReveal" component={LogoReveal} fps={FPS} width={1920} height={1080} durationInFrames={4 * FPS}
      defaultProps={{ name: "Bergwerk Studio", color: "#ffb347" }} />
  </>
);
