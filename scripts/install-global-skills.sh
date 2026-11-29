#!/usr/bin/env bash
# Instala las 100 skills de .claude/skills como skills GLOBALES (todos los proyectos)
# y registra los conectores MCP a nivel de usuario.
# Uso:  bash scripts/install-global-skills.sh [--force]
#   --force  sobrescribe skills que ya existan en ~/.claude/skills
# Claves (opcional, se leen del entorno; nunca se guardan en el repo):
#   FIRECRAWL_API_KEY, PERPLEXITY_API_KEY, POSTHOG_API_KEY
set -euo pipefail
SRC="$(cd "$(dirname "$0")/.." && pwd)/.claude/skills"
DEST="${CLAUDE_HOME:-$HOME/.claude}/skills"
FORCE=0; [ "${1:-}" = "--force" ] && FORCE=1
mkdir -p "$DEST"
n=0; skipped=0
for d in "$SRC"/*/; do
  name="$(basename "$d")"
  if [ -e "$DEST/$name" ] && [ $FORCE -eq 0 ]; then echo "  = $name (ya existe, se omite)"; skipped=$((skipped+1)); continue; fi
  rm -rf "$DEST/$name"; cp -R "$d" "$DEST/$name"; n=$((n+1))
done
echo "Skills instaladas: $n · omitidas: $skipped → $DEST"

if command -v claude >/dev/null 2>&1; then
  add() { claude mcp add --scope user "$@" >/dev/null 2>&1 && echo "  MCP ok: $1" || echo "  MCP omitido (¿ya existe?): $1"; }
  add playwright -- npx -y @playwright/mcp@0.0.86 --headless
  [ -n "${FIRECRAWL_API_KEY:-}" ]  && add firecrawl  -e FIRECRAWL_API_KEY="$FIRECRAWL_API_KEY"   -- npx -y firecrawl-mcp@3.42.0 || echo "  firecrawl: define FIRECRAWL_API_KEY y repite"
  [ -n "${PERPLEXITY_API_KEY:-}" ] && add perplexity -e PERPLEXITY_API_KEY="$PERPLEXITY_API_KEY" -- npx -y @perplexity-ai/mcp-server@1.5.0 || echo "  perplexity: define PERPLEXITY_API_KEY y repite"
  [ -n "${POSTHOG_API_KEY:-}" ]    && add posthog --transport http https://mcp.posthog.com/mcp --header "Authorization: Bearer $POSTHOG_API_KEY" || echo "  posthog: define POSTHOG_API_KEY y repite"
else
  echo "CLI 'claude' no encontrado: se omiten los conectores MCP."
fi
echo "Listo. Reinicia Claude Code para ver las skills."
