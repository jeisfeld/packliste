<?php
declare(strict_types=1);

ini_set('display_errors', '0');

require __DIR__ . '/../lib/database.php';
require __DIR__ . '/../lib/accounts.php';
require __DIR__ . '/../lib/http.php';
require __DIR__ . '/../lib/auth.php';
require __DIR__ . '/../lib/packing.php';
require __DIR__ . '/../lib/exchange.php';

try {
    $config = configuration();
    startWeb($config);
    $db = connect($config);
    $user = currentUser($db);
    if ($user === null) {
        throw new RequestError('Bitte melde dich erneut an.', 401);
    }
    $csrf = $_SESSION['csrf'];
    $validCsrf = is_string($_SERVER['HTTP_X_CSRF_TOKEN'] ?? null) && hash_equals($csrf, $_SERVER['HTTP_X_CSRF_TOKEN']);
    session_write_close();
    $store = new PackingStore($db, (int) $user['id']);
    $method = $_SERVER['REQUEST_METHOD'];
    if ($method === 'GET') {
        if (isset($_GET['suggest'])) {
            $kind = $_GET['suggest'];
            $prefix = $_GET['prefix'] ?? '';
            if (!is_string($kind) || !is_string($prefix)) {
                throw new RequestError('Ungültige Suchanfrage.', 422);
            }
            jsonResponse(['suggestions' => $store->nameSuggestions($kind, $prefix)]);
        }
        if (($_GET['report'] ?? '') === 'duplicates') {
            jsonResponse(['duplicates' => $store->duplicateReport()]);
        }
        $listId = $_GET['list'] ?? null;
        $format = $_GET['export'] ?? null;
        if ($format === null) {
            if ($listId === null) {
                jsonResponse(['lists' => $store->summaries(), 'csrf' => $csrf]);
            }
            $revision = $_GET['revision'] ?? null;
            if ($revision !== null && $listId !== 'all') {
                if (!is_string($revision) || !preg_match('/\A[0-9]{1,10}\z/', $revision)) {
                    throw new RequestError('Ungültige Listenrevision.', 422);
                }
                $updated = transaction($db, static fn () => $store->detailsSince($listId, $revision));
                jsonResponse($updated === null ? ['unchanged' => true, 'csrf' => $csrf] : ['list' => $updated, 'csrf' => $csrf]);
            }
            $list = transaction($db, static fn () => $listId === 'all' ? $store->allItems() : $store->details($listId));
            jsonResponse(['list' => $list, 'csrf' => $csrf]);
        }
        if (!$validCsrf) {
            throw new RequestError('Die Seite ist abgelaufen. Bitte lade sie neu.', 403);
        }
        if (!in_array($format, ['json', 'csv'], true)) {
            throw new RequestError('Ungültiges Exportformat.', 422);
        }
        $lists = transaction($db, static function () use ($store, $listId): array {
            if ($listId !== null) {
                return [exchangeList($store->details($listId))];
            }
            return array_map(static fn ($summary) => exchangeList($store->details($summary['id'])), $store->summaries());
        });
        header('Content-Disposition: attachment; filename="packlisten.' . $format . '"');
        if ($format === 'json') {
            jsonResponse(['schemaVersion' => 1, 'lists' => $lists]);
        }
        header('Content-Type: text/csv; charset=utf-8');
        writePackingCsv(fopen('php://output', 'wb'), $lists);
        exit;
    }
    if ($method !== 'POST') {
        header('Allow: GET, POST');
        throw new RequestError('Nicht unterstützte HTTP-Methode.', 405);
    }
    if (!$validCsrf) {
        throw new RequestError('Die Seite ist abgelaufen. Bitte lade sie neu.', 403);
    }
    if (strtolower(trim(explode(';', $_SERVER['CONTENT_TYPE'] ?? '')[0])) !== 'application/json') {
        throw new RequestError('Erwartet wird application/json.', 415);
    }
    $limit = 6 * PACKING_IMPORT_BYTES + 8192;
    $body = file_get_contents('php://input', false, null, 0, $limit + 1);
    if ($body === false || strlen($body) > $limit) {
        throw new RequestError('Die Anfrage ist zu groß.', 413);
    }
    $data = json_decode($body, true, 16);
    unset($body);
    if (!is_array($data) || !is_string($data['action'] ?? null)) {
        throw new RequestError('Ungültige JSON-Anfrage.', 400);
    }
    $action = $data['action'];
    if ($action === 'preview-import' || $action === 'import') {
        [$lists, $reset, $missing, $receipt] = packingImport($data);
        if ($action === 'preview-import') {
            jsonResponse(['preview' => packingPreview($lists, $reset), 'missingPacked' => $missing, 'receipt' => $receipt]);
        }
        if (!is_string($data['receipt'] ?? null) || !hash_equals($receipt, $data['receipt'])) {
            throw new RequestError('Bitte prüfe die Vorschau der aktuellen Datei.', 409);
        }
        $ids = [];
        accountMutation($db, $user, 'user', static function () use ($lists, $store, $reset, &$ids): void {
            foreach ($lists as $list) {
                $ids[] = $store->insertTree($list, $reset);
            }
        });
        jsonResponse(['ids' => $ids], 201);
    }
    $result = [];
    accountMutation($db, $user, 'user', static function () use ($store, $action, $data, &$result): void {
        $result = $store->change($action, $data);
    });
    jsonResponse($result + ['ok' => true]);
} catch (PackingDuplicate $error) {
    jsonResponse(['error' => $error->getMessage(), 'matches' => $error->matches], 409);
} catch (RequestError $error) {
    jsonResponse(['error' => $error->getMessage()], $error->getCode());
} catch (Throwable $error) {
    error_log('Packliste Listen-API: ' . get_class($error) . ' (' . $error->getCode() . ')');
    jsonResponse(['error' => 'Packliste ist gerade nicht verfügbar.'], 500);
}
