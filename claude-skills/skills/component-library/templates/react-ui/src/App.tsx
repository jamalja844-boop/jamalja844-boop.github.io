import { motion, useReducedMotion } from "motion/react";
import { Calendar, Film, LayoutGrid } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Card, CardText, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle, DialogTrigger, DialogClose } from "@/components/ui/dialog";

const items = [
  { icon: Film, title: "Video", text: "Korte films voor social media en websites, met ondertitels in vijf talen." },
  { icon: LayoutGrid, title: "Websites", text: "Snelle, toegankelijke sites met componenten die je zelf beheert." },
  { icon: Calendar, title: "Planning", text: "Vaste opleverdata en een preview voordat er iets live gaat." },
];

export default function App() {
  const reduce = useReducedMotion();
  return (
    <main className="mx-auto max-w-5xl px-5 py-16 sm:py-24">
      <p className="font-semibold text-accent">Componentenbibliotheek</p>
      <h1 className="mt-3 max-w-2xl font-display text-4xl font-semibold leading-tight sm:text-5xl">Bouwstenen die je zelf in handen hebt.</h1>
      <p className="mt-4 max-w-xl text-lg text-muted">Knoppen, kaarten en een dialoog op basis van Radix en Tailwind. De code staat in je eigen project.</p>
      <div className="mt-8 flex flex-wrap gap-3">
        <Dialog>
          <DialogTrigger asChild>
            <Button>Plan een gesprek</Button>
          </DialogTrigger>
          <DialogContent>
            <DialogTitle>Gesprek plannen</DialogTitle>
            <DialogDescription>Dit is een voorbeeld; er wordt niets verstuurd.</DialogDescription>
            <div className="mt-6 flex justify-end">
              <DialogClose asChild>
                <Button variant="outline">Sluiten</Button>
              </DialogClose>
            </div>
          </DialogContent>
        </Dialog>
        <Button variant="outline" asChild>
          <a href="#diensten">Bekijk diensten</a>
        </Button>
      </div>
      <section id="diensten" aria-labelledby="diensten-titel" className="mt-20">
        <h2 id="diensten-titel" className="font-display text-3xl font-semibold">Diensten</h2>
        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          {items.map(({ icon: Icon, title, text }, i) => (
            <motion.div
              key={title}
              initial={reduce ? false : { opacity: 0, y: 16 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true }}
              transition={{ duration: 0.4, delay: i * 0.08 }}
            >
              <Card className="h-full">
                <Icon aria-hidden className="size-6 text-primary" />
                <CardTitle className="mt-4">{title}</CardTitle>
                <CardText>{text}</CardText>
              </Card>
            </motion.div>
          ))}
        </div>
      </section>
    </main>
  );
}
