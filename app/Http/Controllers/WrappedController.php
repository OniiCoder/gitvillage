<?php

namespace App\Http\Controllers;

use App\Services\GitHubWrappedService;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;

class WrappedController extends Controller
{
    public function show(Request $request, string $username, GitHubWrappedService $service): JsonResponse
    {
        $normalized = $service->normalizeUsername($username);
        if ($normalized === null) {
            return response()->json([
                'message' => 'Invalid GitHub username format.',
            ], 422);
        }

        $yearParam = $request->query('year');
        $year = is_numeric($yearParam) ? (int) $yearParam : (int) gmdate('Y');

        $data = $service->fetchWrapped($normalized, $year);
        if ($data === null) {
            return response()->json([
                'message' => "Could not find public {$year} GitHub activity for @{$normalized}.",
            ], 404);
        }

        return response()->json($data, 200, [
            'Cache-Control' => 'public, max-age=600',
        ]);
    }
}
