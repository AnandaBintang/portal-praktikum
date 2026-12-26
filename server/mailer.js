/** Email keluar lewat API transaksional Brevo (VPS hanya melayani HTTP/HTTPS). */
export const mailConfigured = () => Boolean(process.env.BREVO_API_KEY && process.env.MAIL_FROM);

export async function sendEmail({ to, subject, text, html, replyTo }) {
  const res = await fetch(process.env.BREVO_API_URL || "https://api.brevo.com/v3/smtp/email", {
    method: "POST",
    headers: { "api-key": process.env.BREVO_API_KEY, "Content-Type": "application/json" },
    body: JSON.stringify({
      sender: { name: "Portal Praktikum", email: process.env.MAIL_FROM },
      to: [{ email: to }],
      ...(replyTo && { replyTo: { email: replyTo } }),
      subject,
      textContent: text,
      ...(html && { htmlContent: html }),
    }),
    signal: AbortSignal.timeout(10000),
  });
  if (!res.ok) throw new Error(`Brevo menjawab ${res.status}: ${(await res.text()).slice(0, 200)}`);
}
