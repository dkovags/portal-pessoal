<?php
// DiaCerto: teste da hospedagem antes de instalar a API.
// 1. Cole abaixo a DATABASE_URL do Neon (São Paulo).
// 2. Suba este arquivo para a pasta pública do cPanel e abra no navegador.
// 3. APAGUE o arquivo depois do teste: ele contém a senha do banco.

const DATABASE_URL = 'COLE_AQUI_A_DATABASE_URL';

header('Content-Type: text/plain; charset=utf-8');
$ok = fn ($b) => $b ? 'OK   ' : 'FALHA';

echo "PHP " . PHP_VERSION . "\n";
echo $ok(version_compare(PHP_VERSION, '8.3.0', '>=')) . " PHP 8.3 ou mais novo (exigido pelo Laravel 13)\n";
foreach (['pdo_pgsql', 'curl', 'mbstring', 'openssl', 'intl', 'json', 'tokenizer', 'xml', 'ctype', 'fileinfo'] as $e) {
    echo $ok(extension_loaded($e)) . " extensão {$e}\n";
}

$u = parse_url(DATABASE_URL);
if (!$u || empty($u['host'])) exit("\nPreencha DATABASE_URL no topo do arquivo.\n");

// conexão direta (porta 5432)
echo "\nPorta 5432: ";
$s = @fsockopen($u['host'], 5432, $errno, $errstr, 8);
echo $s ? "aberta\n" : "bloqueada ({$errstr})\n";
if ($s) fclose($s);

if (extension_loaded('pdo_pgsql')) {
    try {
        $ep = preg_replace('/-pooler$/', '', explode('.', $u['host'])[0]);
        $pdo = new PDO("pgsql:host={$u['host']};port=5432;dbname=" . ltrim($u['path'], '/') . ";sslmode=require;options='endpoint={$ep}'",
            urldecode($u['user']), urldecode($u['pass']), [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION, PDO::ATTR_TIMEOUT => 8]);
        $t = microtime(true);
        $n = $pdo->query('select count(*) from diacerto.diaristas')->fetchColumn();
        printf("OK    PDO conectou (%d diaristas, %.0f ms por consulta)\n", $n, (microtime(true) - $t) * 1000);
    } catch (Throwable $e) {
        echo "FALHA PDO: " . $e->getMessage() . "\n";
    }
}

// SQL por HTTP do Neon (porta 443): alternativa se a 5432 estiver bloqueada
if (extension_loaded('curl')) {
    $ch = curl_init("https://{$u['host']}/sql");
    curl_setopt_array($ch, [CURLOPT_POST => true, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 15,
        CURLOPT_HTTPHEADER => ['Content-Type: application/json', 'Neon-Connection-String: ' . DATABASE_URL],
        CURLOPT_POSTFIELDS => json_encode(['query' => 'select count(*) as n from diacerto.diaristas', 'params' => []])]);
    $t = microtime(true);
    $r = curl_exec($ch);
    $st = curl_getinfo($ch, CURLINFO_HTTP_CODE);
    printf("%s HTTP do Neon: status %d (%.0f ms)\n", $ok($st === 200), $st, (microtime(true) - $t) * 1000);
}

echo "\nResultado: se o PDO deu OK, use DIACERTO_EXECUTOR=pdo. Se só o HTTP deu OK, use DIACERTO_EXECUTOR=http.\n";
echo "Agora apague este arquivo.\n";
