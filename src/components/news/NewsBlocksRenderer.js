import React from 'react';
import { View, Text, Image, TouchableOpacity, StyleSheet } from 'react-native';
import LinkedText from '../LinkedText';
import NewsEmbed from './NewsEmbed';
import { fontFor } from './newsContent';

/**
 * Renders a rich news article. `renderAfterParagraph(n)` lets the screen slot content (ads, related
 * cards) in after the n-th paragraph; `onImagePress(url)` opens an image full screen.
 */
export default function NewsBlocksRenderer({ blocks, fontStyle, colors, isDarkMode, onImagePress, renderAfterParagraph }) {
    const font = fontFor(fontStyle);
    let paragraphCount = 0;

    return (
        <View>
            {blocks.map((b, i) => {
                let node = null;
                if (b.type === 'paragraph') {
                    paragraphCount += 1;
                    node = (
                        <LinkedText style={[styles.paragraph, { color: colors.text, fontFamily: font.regular }]}>{b.text}</LinkedText>
                    );
                } else if (b.type === 'heading') {
                    node = (
                        <Text style={[b.level === 3 ? styles.h3 : styles.h2, { color: colors.text, fontFamily: font.bold }]}>{b.text}</Text>
                    );
                } else if (b.type === 'quote') {
                    node = (
                        <View style={[styles.quote, { borderLeftColor: colors.primary, backgroundColor: isDarkMode ? '#0f2a22' : '#ecfdf5' }]}>
                            <Text style={[styles.quoteText, { color: colors.text, fontFamily: font.regular }]}>“{b.text}”</Text>
                            {b.cite ? <Text style={[styles.cite, { color: colors.textDim }]}>— {b.cite}</Text> : null}
                        </View>
                    );
                } else if (b.type === 'image') {
                    const ratio = b.width && b.height ? b.width / b.height : 16 / 10;
                    node = (
                        <View>
                            <TouchableOpacity activeOpacity={0.9} onPress={() => onImagePress && onImagePress(b.url)}>
                                <Image source={{ uri: b.url }} style={[styles.image, { aspectRatio: Math.max(0.5, Math.min(ratio, 2.5)) }]} resizeMode="cover" />
                            </TouchableOpacity>
                            {b.caption ? <Text style={[styles.caption, { color: colors.textDim }]}>{b.caption}</Text> : null}
                        </View>
                    );
                } else if (b.type === 'embed') {
                    node = <NewsEmbed block={b} colors={colors} isDarkMode={isDarkMode} fontFamily={font.bold} />;
                }
                if (!node) return null;
                const extra = b.type === 'paragraph' && renderAfterParagraph ? renderAfterParagraph(paragraphCount) : null;
                return (
                    <React.Fragment key={i}>
                        <View style={styles.block}>{node}</View>
                        {extra}
                    </React.Fragment>
                );
            })}
        </View>
    );
}

const styles = StyleSheet.create({
    block: { marginBottom: 18 },
    paragraph: { fontSize: 17, lineHeight: 29 },
    h2: { fontSize: 22, lineHeight: 31, marginTop: 6 },
    h3: { fontSize: 19, lineHeight: 27, marginTop: 4 },
    quote: { borderLeftWidth: 4, borderRadius: 10, paddingVertical: 12, paddingHorizontal: 14 },
    quoteText: { fontSize: 17, lineHeight: 28, fontStyle: 'italic' },
    cite: { fontSize: 13, marginTop: 6, fontFamily: 'Outfit_600SemiBold' },
    image: { width: '100%', borderRadius: 14, backgroundColor: '#e5e7eb' },
    caption: { fontSize: 13, lineHeight: 19, marginTop: 8, textAlign: 'center', fontFamily: 'Outfit_400Regular' },
});
