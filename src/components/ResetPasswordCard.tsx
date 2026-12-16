"use client";

import { useEffect, useState, type FormEvent } from "react";
import { ArrowLeft, CheckCircle2, Loader2 } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";

interface ResetPasswordCardProps {
  token: string;
}

export function ResetPasswordCard({ token }: ResetPasswordCardProps) {
  const router = useRouter();
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      const timer = setTimeout(() => {
        router.replace("/admin");
      }, 2500);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [token, router]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError(null);

    if (newPassword.length < 6) {
      setError("A nova senha deve ter no mínimo 6 caracteres.");
      return;
    }

    if (newPassword !== confirmPassword) {
      setError("As senhas informadas não conferem.");
      return;
    }

    setLoading(true);

    try {
      const response = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, newPassword }),
      });

      const payload = (await response.json()) as {
        message?: string;
        error?: string;
      };

      if (!response.ok) {
        setError(payload.error ?? "Não foi possível redefinir a senha.");
        return;
      }

      setSuccessMessage(payload.message ?? "Senha redefinida com sucesso.");
      setTimeout(() => {
        router.push("/admin");
      }, 2000);
    } catch {
      setError("Erro de conexão ao redefinir a senha. Tente novamente.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex w-full max-w-xl flex-col items-center">
      <div className="mb-4 flex w-full items-center justify-start">
        <Link
          href="/admin"
          className="inline-flex items-center gap-1.5 text-sm text-zinc-300 transition-colors hover:text-white"
        >
          <ArrowLeft className="h-4 w-4" />
          Voltar ao login
        </Link>
      </div>

      <h1 className="mb-5 text-center text-3xl font-bold tracking-tight text-white sm:text-4xl">
        Redefinir Senha
      </h1>

      <div className="w-full rounded-3xl bg-[#169b42] p-6 shadow-2xl sm:p-8">
        {!token ? (
          <div className="space-y-4 text-center">
            <p
              role="alert"
              className="rounded-xl bg-black/30 px-4 py-3 text-sm font-medium text-amber-100"
            >
              Link inválido ou token ausente. Redirecionando para o login...
            </p>
            <Link
              href="/admin"
              className="inline-flex w-full items-center justify-center rounded-xl bg-[#ffd000] px-6 py-3.5 text-base font-bold text-zinc-950 hover:bg-[#ffda33]"
            >
              Ir para o login
            </Link>
          </div>
        ) : successMessage ? (
          <div className="space-y-4 text-center">
            <div className="flex flex-col items-center gap-2 text-white">
              <CheckCircle2 className="h-10 w-10 text-[#ffd000]" />
              <p role="status" className="text-lg font-bold">
                {successMessage}
              </p>
              <p className="text-sm text-green-50">
                Redirecionando para a tela de login...
              </p>
            </div>
            <Link
              href="/admin"
              className="inline-flex w-full items-center justify-center rounded-xl bg-[#ffd000] px-6 py-3.5 text-base font-bold text-zinc-950 hover:bg-[#ffda33]"
            >
              Entrar agora
            </Link>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-5">
            <p className="text-center text-sm text-green-50">
              Escolha uma nova senha de acesso administrativo (mínimo de 6
              caracteres).
            </p>

            <div>
              <label
                htmlFor="nova-senha"
                className="mb-1.5 block text-base font-bold text-white"
              >
                Nova Senha
              </label>
              <input
                id="nova-senha"
                name="newPassword"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                placeholder="Mínimo de 6 caracteres"
                value={newPassword}
                onChange={(e) => setNewPassword(e.target.value)}
                className="w-full rounded-xl bg-white px-4 py-3.5 text-base font-medium text-zinc-900 placeholder:text-zinc-400 focus:outline-2 focus:outline-offset-2 focus:outline-[#ffd000]"
              />
            </div>

            <div>
              <label
                htmlFor="confirmar-senha"
                className="mb-1.5 block text-base font-bold text-white"
              >
                Confirmar Nova Senha
              </label>
              <input
                id="confirmar-senha"
                name="confirmPassword"
                type="password"
                autoComplete="new-password"
                required
                minLength={6}
                placeholder="Repita a nova senha"
                value={confirmPassword}
                onChange={(e) => setConfirmPassword(e.target.value)}
                className="w-full rounded-xl bg-white px-4 py-3.5 text-base font-medium text-zinc-900 placeholder:text-zinc-400 focus:outline-2 focus:outline-offset-2 focus:outline-[#ffd000]"
              />
            </div>

            {error ? (
              <p
                role="alert"
                className="rounded-xl bg-black/30 px-4 py-2.5 text-sm font-medium text-amber-100"
              >
                {error}
              </p>
            ) : null}

            <button
              type="submit"
              disabled={loading}
              className="flex w-full cursor-pointer items-center justify-center gap-2 rounded-xl bg-[#ffd000] px-6 py-3.5 text-lg font-bold text-zinc-950 shadow-sm transition-all hover:bg-[#ffda33] disabled:cursor-not-allowed disabled:opacity-70"
            >
              {loading ? (
                <>
                  <Loader2 className="h-5 w-5 animate-spin" />
                  salvando...
                </>
              ) : (
                "salvar nova senha"
              )}
            </button>

            <div className="pt-1 text-center">
              <Link
                href="/admin"
                className="text-sm font-medium text-white/95 underline-offset-4 hover:underline"
              >
                Solicitar um novo link de redefinição
              </Link>
            </div>
          </form>
        )}
      </div>
    </div>
  );
}
