"use client";
import { useEffect, useState } from "react";
/** Alterna las dos fotos (inicio/fin) como animación simple. Respeta "reducir movimiento". */
export default function ExerciseImages({ images, name }: { images: string[]; name: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    if (images.length < 2 || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = setInterval(() => setI((x) => (x + 1) % images.length), 900);
    return () => clearInterval(id);
  }, [images]);
  if (!images.length) return null;
  return (<figure style={{ margin: 0 }}>{/* eslint-disable-next-line @next/next/no-img-element */}
    <img src={images[i]} alt={`Ilustración: ${name} (posición ${i + 1} de ${images.length})`} loading="lazy" style={{ width: "100%", borderRadius: 16, background: "#fff", display: "block" }} />
    <figcaption className="small muted" style={{ marginTop: ".3rem" }}>Ilustración: free-exercise-db (dominio público)</figcaption></figure>);
}
