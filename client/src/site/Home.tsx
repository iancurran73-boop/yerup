import { useEffect } from "react";
import Rota from "./Rota";
import "./home.css";

declare const __OWN_PICTURES__: boolean;

/* The marketing page. The design is the Construct "Rota" template, re-aimed at Yer Up.
   Links out of this page are full page loads, so the app's styles never mix with it. */
export default function Home() {
  useEffect(() => {
    document.title = "Yer Up! Karaoke, quiz and bingo nights from your customers' phones";
    const d = document.querySelector('meta[name="description"]');
    if (d) d.setAttribute("content", "Yer Up runs pub entertainment from one QR code: karaoke lists and song requests, quizzes, bingo, a prize wheel and a numbers draw on your own TV. From £4.99 a month, first month free.");
  }, []);
  return (
    <div className="yu-home">
    <Rota
      flow
      tour={false}
      sound={false}
      brand="Yer Up"
      heat="#d43a1f"
      images={__OWN_PICTURES__ ? "/rota/" : undefined}
      onCta={(what) => {
        if (what === "login") location.href = "/login";
        else if (what === "Yer Up Pro") location.href = "/gameshow";
        else if (what === "Pub" || what === "Pub, your own look") location.href = "/signup?kind=pub";
        else location.href = "/signup";
      }}
    />
    </div>
  );
}
