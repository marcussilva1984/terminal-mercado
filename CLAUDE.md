@AGENTS.md

## Regra crítica — CRON_SECRET

O `CRON_SECRET` protege os endpoints de cron deste projeto. Deve estar sincronizado com o Vercel.

Sempre que alterar `CRON_SECRET` no Vercel (via MCP ou dashboard), atualizar **imediatamente** o secret `CRON_SECRET` no GitHub (`Settings → Secrets and variables → Actions`) deste repo e do `radar-macro`.

Fluxo obrigatório:
1. Gerar novo valor
2. Atualizar no Vercel (`edit_project_env`)
3. Atualizar no GitHub via browser (gh secret set está bloqueado no modo auto)
4. Verificar que o deploy/cron responde antes de encerrar

**Nunca alterar só um lado.**
