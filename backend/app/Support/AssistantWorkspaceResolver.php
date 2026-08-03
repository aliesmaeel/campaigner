<?php

namespace App\Support;

use App\Models\User;
use App\Models\Workspace;
use Illuminate\Support\Collection;

/**
 * Resolve which workspace an assistant create-contact action should use.
 */
class AssistantWorkspaceResolver
{
    /**
     * @param  array<string, mixed>  $draft
     * @return array{
     *   status: 'resolved'|'needs_choice'|'not_found'|'ambiguous'|'empty',
     *   workspace?: Workspace,
     *   matches?: list<Workspace>,
     *   available?: list<array{id: int|string, name: string, slug: ?string}>,
     *   query?: string
     * }
     */
    public static function resolve(User $user, Workspace $current, array $draft): array
    {
        $memberships = $user->workspaces()
            ->orderBy('name')
            ->get(['workspaces.id', 'workspaces.name', 'workspaces.slug', 'workspaces.owner_id']);

        if ($memberships->isEmpty()) {
            return ['status' => 'empty', 'available' => []];
        }

        $available = self::availableList($memberships, $current);

        if (! empty($draft['target_workspace_id'])) {
            $found = $memberships->firstWhere('id', (int) $draft['target_workspace_id']);
            if ($found) {
                return ['status' => 'resolved', 'workspace' => $found, 'available' => $available];
            }

            return ['status' => 'not_found', 'query' => (string) $draft['target_workspace_id'], 'available' => $available];
        }

        if (! empty($draft['workspace_id'])) {
            $found = $memberships->firstWhere('id', (int) $draft['workspace_id']);
            if ($found) {
                return ['status' => 'resolved', 'workspace' => $found, 'available' => $available];
            }

            return ['status' => 'not_found', 'query' => (string) $draft['workspace_id'], 'available' => $available];
        }

        if (! empty($draft['use_current_workspace'])) {
            $found = $memberships->firstWhere('id', (int) $current->id) ?? $current;

            return ['status' => 'resolved', 'workspace' => $found, 'available' => $available];
        }

        $name = trim((string) ($draft['workspace_name'] ?? ''));
        if ($name !== '') {
            return self::matchByName($name, $memberships, $current, $available);
        }

        // Always ask unless the user named a workspace (or said this/current).
        return [
            'status' => 'needs_choice',
            'available' => $available,
        ];
    }

    /**
     * @param  Collection<int, Workspace>  $memberships
     * @param  list<array{id: int|string, name: string, slug: ?string}>  $available
     * @return array<string, mixed>
     */
    public static function matchByName(string $name, Collection $memberships, Workspace $current, array $available): array
    {
        $lower = mb_strtolower(trim($name));
        $lower = preg_replace('/^(?:the\s+)?workspace\s+/u', '', $lower) ?? $lower;
        $lower = trim($lower, " \t\"'`");

        if (in_array($lower, ['this', 'this one', 'this workspace', 'current', 'current workspace', 'here', 'same'], true)) {
            $found = $memberships->firstWhere('id', (int) $current->id) ?? $current;

            return ['status' => 'resolved', 'workspace' => $found, 'available' => $available];
        }

        if (preg_match('/^#?(\d+)$/', $lower, $m)) {
            $found = $memberships->firstWhere('id', (int) $m[1]);
            if ($found) {
                return ['status' => 'resolved', 'workspace' => $found, 'available' => $available];
            }

            return ['status' => 'not_found', 'query' => $name, 'available' => $available];
        }

        $exact = $memberships->filter(function (Workspace $ws) use ($lower) {
            return mb_strtolower((string) $ws->name) === $lower
                || mb_strtolower((string) ($ws->slug ?? '')) === $lower;
        })->values();

        if ($exact->count() === 1) {
            return ['status' => 'resolved', 'workspace' => $exact->first(), 'available' => $available];
        }
        if ($exact->count() > 1) {
            return [
                'status' => 'ambiguous',
                'matches' => $exact->all(),
                'query' => $name,
                'available' => $available,
            ];
        }

        $partial = $memberships->filter(function (Workspace $ws) use ($lower) {
            $n = mb_strtolower((string) $ws->name);
            $s = mb_strtolower((string) ($ws->slug ?? ''));

            return ($n !== '' && str_contains($n, $lower))
                || ($s !== '' && str_contains($s, $lower));
        })->values();

        if ($partial->count() === 1) {
            return ['status' => 'resolved', 'workspace' => $partial->first(), 'available' => $available];
        }
        if ($partial->count() > 1) {
            return [
                'status' => 'ambiguous',
                'matches' => $partial->all(),
                'query' => $name,
                'available' => $available,
            ];
        }

        return ['status' => 'not_found', 'query' => $name, 'available' => $available];
    }

    /**
     * Extract workspace hint phrases from free text into create-contact args.
     *
     * @return array<string, mixed>
     */
    public static function extractFromText(string $question): array
    {
        $args = [];
        if (preg_match('/\b(?:in|into|for|to)\s+(?:the\s+)?(?:current|this)\s+workspace\b/iu', $question)
            || preg_match('/\b(?:this|current)\s+workspace\b/iu', $question)
            || preg_match('/\buse\s+(?:the\s+)?(?:current|this)\s+workspace\b/iu', $question)) {
            $args['use_current_workspace'] = true;

            return $args;
        }

        // “in Sales workspace”
        if (preg_match('/\b(?:in|into)\s+([A-Za-z0-9][\w\s-]{0,60}?)\s+workspace\b/iu', $question, $m)) {
            $candidate = trim($m[1]);
            if (! in_array(mb_strtolower($candidate), ['this', 'the', 'current', 'my', 'a', 'an'], true)) {
                $args['workspace_name'] = $candidate;

                return $args;
            }
        }

        if (preg_match('/\bworkspace\s+(?:named|called|#)\s*[“"\']?([^”"\',.;\n]+)[”"\']?/iu', $question, $m)) {
            $args['workspace_name'] = trim($m[1]);

            return $args;
        }

        if (preg_match('/\b(?:in|into|for)\s+workspace\s+[“"\']?([^”"\',.;\n]+)[”"\']?/iu', $question, $m)) {
            $name = trim($m[1]);
            // Avoid trailing filler words when the match is greedy
            $name = preg_replace('/\s+(please|thanks|thank you)$/iu', '', $name) ?? $name;
            if ($name !== '') {
                $args['workspace_name'] = $name;

                return $args;
            }
        }

        if (preg_match('/\b(?:in|into|for)\s+[“"\']([^”"\']+)[”"\']\s*(?:workspace)?/iu', $question, $m)) {
            $args['workspace_name'] = trim($m[1]);

            return $args;
        }

        return $args;
    }

    /**
     * @param  Collection<int, Workspace>  $memberships
     * @return list<array{id: int|string, name: string, slug: ?string, is_current: bool}>
     */
    public static function availableList(Collection $memberships, Workspace $current): array
    {
        return $memberships->map(static function (Workspace $ws) use ($current) {
            return [
                'id' => $ws->id,
                'name' => (string) ($ws->name ?: ('#'.$ws->id)),
                'slug' => $ws->slug,
                'is_current' => (int) $ws->id === (int) $current->id,
            ];
        })->values()->all();
    }
}
