import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { ArrowDownLeft, ArrowUpRight, RotateCcw } from 'lucide-react-native';
import type { RewardTransactionItem } from '../../services/rewardsService';

interface TransactionRowProps {
  item: RewardTransactionItem;
}

export const TransactionRow: React.FC<TransactionRowProps> = React.memo(({ item }) => {
  const isEarned = item.points > 0 || item.type === 'EARNED';
  const isReversed = item.type === 'REVERSED';

  const formattedDate = React.useMemo(() => {
    try {
      return new Date(item.createdAt).toLocaleString('en-IN', {
        day: 'numeric',
        month: 'short',
        hour: 'numeric',
        minute: '2-digit',
      });
    } catch {
      return item.createdAt;
    }
  }, [item.createdAt]);

  const pointsText =
    item.points > 0 ? `+${item.points} FP` : `${item.points} FP`;

  return (
    <View style={styles.row}>
      <View
        style={[
          styles.iconBox,
          isEarned ? styles.iconEarned : styles.iconSpent,
        ]}
      >
        {isReversed ? (
          <RotateCcw size={15} color="#4B5563" />
        ) : isEarned ? (
          <ArrowUpRight size={15} color="#2F7D16" />
        ) : (
          <ArrowDownLeft size={15} color="#4B5563" />
        )}
      </View>

      <View style={styles.middle}>
        <Text style={styles.title} numberOfLines={2}>
          {item.description}
        </Text>
        <Text style={styles.meta}>
          {formattedDate}
          {item.status ? ` • ${item.status}` : ''}
        </Text>
      </View>

      <Text
        style={[
          styles.points,
          isEarned ? styles.pointsEarned : styles.pointsSpent,
        ]}
      >
        {pointsText}
      </Text>
    </View>
  );
});

const styles = StyleSheet.create({
  row: {
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#E5E7E2',
    padding: 13,
    marginBottom: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconBox: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconEarned: {
    backgroundColor: '#EAF4E3',
  },
  iconSpent: {
    backgroundColor: '#F3F7EE',
  },
  middle: {
    flex: 1,
  },
  title: {
    fontSize: 13,
    fontWeight: '600',
    color: '#111111',
  },
  meta: {
    fontSize: 11,
    color: '#4B5563',
    marginTop: 2,
  },
  points: {
    fontSize: 13,
    fontWeight: '800',
  },
  pointsEarned: {
    color: '#2F7D16',
  },
  pointsSpent: {
    color: '#4B5563',
  },
});
