"use client";
import { Btn, Card, Empty } from "@/components/ui";
import { TriangleAlert } from "lucide-react";
export default function Err({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) { return <Card><Empty icon={TriangleAlert} title="Dit scherm kon niet worden getoond" action={<Btn v="primary" onClick={reset}>Opnieuw proberen</Btn>}>Uw gegevens zijn niet gewijzigd. Blijft dit gebeuren, geef dan deze melding door: {error.digest ?? error.message}</Empty></Card>; }
