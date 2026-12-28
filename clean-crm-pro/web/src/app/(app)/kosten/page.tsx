"use client";
import { Wallet } from "lucide-react";
import { EntityList } from "@/components/table";
import { PageHead } from "@/components/ui";
import { today } from "@/lib/format";
export default function Kosten() { return <><PageHead title="Kosten" sub="Koppel kosten aan een klant om de winst per klant te zien." /><EntityList name="expenses" filters={["category"]} icon={Wallet} init={{ date: today() }} empty="Leg hier materiaal, vervoer en andere kosten vast." /></>; }
