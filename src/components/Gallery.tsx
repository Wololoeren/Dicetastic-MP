"use client";
import { useState, type ReactNode } from "react";
import { ABILITY_LIST, CLASS_LIST } from "@/game/cards";
import { AbilityCard, ClassCard } from "./Cards";

const TAGS = ["Good", "Lawful", "Neutral", "Chaotic", "Evil"];

export default function Gallery({ onBack, sound }: { onBack: () => void; sound: ReactNode }) {
  const [tab, setTab] = useState<"classes" | "abilities">("classes");
  const [tag, setTag] = useState<string | null>(null);
  const [find, setFind] = useState("");
  const q = find.trim().toLowerCase();
  const classes = CLASS_LIST.filter((c) => (!tag || c.tag === tag) && (!q || `${c.name} ${c.abilities.map((a) => a.text).join(" ")}`.toLowerCase().includes(q)));
  const abilities = ABILITY_LIST.filter((c) => !q || `${c.name} ${c.text}`.toLowerCase().includes(q));
  const none = tab === "classes" ? !classes.length : !abilities.length;
  return (
    <main className="app">
      <div className="topBar"><button type="button" className="barButton" onClick={onBack}>Back</button><span className="barText">Vanilla set</span><span className="barEnd">{sound}</span></div>
      <section className="gallery">
        <h1 className="sectionTitle"><span>The cards</span></h1>
        <div className="filters">
          <button type="button" className="barButton" aria-pressed={tab === "classes"} onClick={() => setTab("classes")}>55 classes</button>
          <button type="button" className="barButton" aria-pressed={tab === "abilities"} onClick={() => setTab("abilities")}>Ability cards</button>
          <input className="field" type="search" placeholder="Search" aria-label="Search the cards" value={find} onChange={(e) => setFind(e.target.value)} />
        </div>
        {tab === "classes" ? (
          <div className="filters">{TAGS.map((t) => <button key={t} type="button" className="barButton" aria-pressed={tag === t} onClick={() => setTag(tag === t ? null : t)}>{t}</button>)}</div>
        ) : <p className="lead">The ability deck has 55 cards. The number below a card is how many copies are in it.</p>}
        {none && <p className="lead">No card matches.</p>}
        <div className="cardRow">
          {tab === "classes" ? classes.map((c) => <ClassCard key={c.id} id={c.id} />)
            : abilities.map((c) => <AbilityCard key={c.id} id={c.id} under={<span className="price">{c.copies.length}×</span>} />)}
        </div>
      </section>
    </main>
  );
}
