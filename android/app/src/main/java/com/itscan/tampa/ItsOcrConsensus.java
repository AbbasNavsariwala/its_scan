package com.itscan.tampa;

import java.util.ArrayList;
import java.util.HashMap;
import java.util.LinkedHashSet;
import java.util.List;
import java.util.Map;
import java.util.Set;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

final class ItsOcrConsensus {
    private static final Pattern ITS_PATTERN = Pattern.compile("(?<!\\d)(\\d{8})(?!\\d)");
    private final Map<String, Integer> consecutiveMatches = new HashMap<>();

    static Set<String> extractCandidates(String rawText) {
        Set<String> candidates = new LinkedHashSet<>();
        String compact = rawText.replaceAll("[\\s-]", "");
        Matcher matcher = ITS_PATTERN.matcher(compact);
        while (matcher.find()) candidates.add(matcher.group(1));
        return candidates;
    }

    Decision update(Set<String> candidates) {
        consecutiveMatches.keySet().removeIf(candidate -> !candidates.contains(candidate));
        for (String candidate : candidates) {
            consecutiveMatches.put(candidate, consecutiveMatches.getOrDefault(candidate, 0) + 1);
        }

        int bestCount = candidates.stream().mapToInt(candidate -> consecutiveMatches.getOrDefault(candidate, 0)).max().orElse(0);
        if (candidates.size() == 1 && bestCount >= 3) {
            return new Decision(candidates.iterator().next(), List.of(), bestCount);
        }
        if (candidates.size() > 1 && candidates.stream().allMatch(candidate -> consecutiveMatches.getOrDefault(candidate, 0) >= 3)) {
            return new Decision("", new ArrayList<>(candidates), bestCount);
        }
        return new Decision("", List.of(), bestCount);
    }

    void clear() {
        consecutiveMatches.clear();
    }

    static final class Decision {
        final String confirmedIts;
        final List<String> choices;
        final int bestCount;

        Decision(String confirmedIts, List<String> choices, int bestCount) {
            this.confirmedIts = confirmedIts;
            this.choices = choices;
            this.bestCount = bestCount;
        }
    }
}
