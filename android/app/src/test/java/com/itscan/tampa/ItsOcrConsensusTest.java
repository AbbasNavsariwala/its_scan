package com.itscan.tampa;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertTrue;

import java.util.LinkedHashSet;
import java.util.Set;
import org.junit.Test;

public class ItsOcrConsensusTest {
    @Test
    public void extractsOnlyStandaloneEightDigitNumbers() {
        assertEquals(Set.of("12345678"), ItsOcrConsensus.extractCandidates("ITS 1234 5678"));
        assertTrue(ItsOcrConsensus.extractCandidates("123456789").isEmpty());
        assertTrue(ItsOcrConsensus.extractCandidates("12O45678").isEmpty());
    }

    @Test
    public void confirmsAfterThreeMatchingFrames() {
        ItsOcrConsensus consensus = new ItsOcrConsensus();
        assertTrue(consensus.update(Set.of("12345678")).confirmedIts.isEmpty());
        assertTrue(consensus.update(Set.of("12345678")).confirmedIts.isEmpty());
        assertEquals("12345678", consensus.update(Set.of("12345678")).confirmedIts);
    }

    @Test
    public void mismatchResetsTheFrameCount() {
        ItsOcrConsensus consensus = new ItsOcrConsensus();
        consensus.update(Set.of("12345678"));
        consensus.update(Set.of("12345678"));
        consensus.update(Set.of("87654321"));
        assertTrue(consensus.update(Set.of("12345678")).confirmedIts.isEmpty());
    }

    @Test
    public void returnsMultipleChoicesAfterThreeFrames() {
        ItsOcrConsensus consensus = new ItsOcrConsensus();
        Set<String> candidates = new LinkedHashSet<>(Set.of("12345678", "87654321"));
        consensus.update(candidates);
        consensus.update(candidates);
        ItsOcrConsensus.Decision decision = consensus.update(candidates);
        assertEquals(2, decision.choices.size());
    }
}
