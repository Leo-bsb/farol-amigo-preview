import { MessageCircle, PhoneOff } from "lucide-react";
import { cn } from "@/lib/cn";

interface WhatsAppButtonProps {
  url: string | null;
  label?: string;
  size?: "xs" | "sm";
  className?: string;
}

/**
 * Abre o WhatsApp com a mensagem já escrita. O envio é sempre manual:
 * o gestor revisa e aperta enviar dentro do próprio WhatsApp.
 */
export function WhatsAppButton({
  url,
  label = "WhatsApp",
  size = "sm",
  className,
}: WhatsAppButtonProps) {
  const classes = cn(
    "btn",
    url ? "btn-primary" : "btn-outline",
    size === "xs" ? "btn-xs" : "btn-sm",
    !url && "cursor-not-allowed opacity-50",
    className,
  );

  if (!url) {
    return (
      <span className={classes} title="Telefone inválido ou ausente para o WhatsApp">
        <PhoneOff size={13} aria-hidden="true" />
        {label}
      </span>
    );
  }

  return (
    <a
      href={url}
      target="_blank"
      rel="noreferrer"
      className={classes}
      title="Abre o WhatsApp com a mensagem pronta. Revise e envie."
    >
      <MessageCircle size={13} aria-hidden="true" />
      {label}
    </a>
  );
}
