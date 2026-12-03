<?php

// Configuração do DiaCerto (lida do .env).
return [
    // conexão do Postgres no Neon (string completa, com usuário e senha)
    'database_url' => env('DATABASE_URL'),
    // 'pdo' (porta 5432, precisa da extensão pdo_pgsql) ou 'http' (SQL por HTTP do Neon, porta 443)
    'executor' => env('DIACERTO_EXECUTOR', 'pdo'),
    // origens que podem chamar a API (separadas por vírgula)
    'origens' => array_values(array_filter(array_map('trim', explode(',', (string) env('ORIGENS', 'https://pessoal.kovags.com'))))),
    // protótipo fechado: e-mails separados por vírgula; vazio abre para qualquer conta Google
    'acesso_restrito_a' => array_values(array_filter(array_map(fn ($e) => strtolower(trim($e)), explode(',', (string) env('ACESSO_RESTRITO_A', ''))))),
    // segredo do token de sessão (ao menos 32 caracteres; gere com: php -r "echo bin2hex(random_bytes(32));")
    'jwt_segredo' => env('JWT_SEGREDO'),
    'sessao_horas' => (int) env('SESSAO_HORAS', 12),
];
