"use client";
import { Tags } from "lucide-react";
import { EntityList } from "@/components/table";
import { PageHead } from "@/components/ui";
export default function Diensten() { return <><PageHead title="Diensten en tarieven" sub="Deze tarieven worden voorgesteld in offertes en in de snelle factuur. U kunt ze daar aanpassen." /><EntityList name="services" filters={["category"]} icon={Tags} empty="Voeg de diensten toe die u aanbiedt." /></>; }
