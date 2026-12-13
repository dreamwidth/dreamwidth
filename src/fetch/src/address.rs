// src/fetch/src/address.rs
//
// Which IP addresses dw-fetch will connect to: ordinary global unicast only.
//
// Authors:
//      Mark Smith <mark@dreamwidth.org>
//
// Copyright (c) 2026 by Dreamwidth Studios, LLC.
//
// This program is free software; you may redistribute it and/or modify it under
// the same terms as Perl itself. For a copy of the license, please reference
// 'perldoc perlartistic' or 'perldoc perlgpl'.

//! The tables follow the IANA registries, as read on 2026-12-11:
//!
//! - <https://www.iana.org/assignments/iana-ipv4-special-registry/>
//! - <https://www.iana.org/assignments/iana-ipv6-special-registry/>
//! - <https://www.iana.org/assignments/ipv6-address-space/>
//!
//! Every special-purpose block is refused, including those IANA marks globally
//! reachable (anycast services, AS112, AMT and the like): none of them is a
//! place a web page is served from. IPv4 multicast is refused too.
//!
//! IPv6 starts from the other end: only 2000::/3, the global unicast space, is
//! accepted, less the special-purpose blocks inside it. Every form which carries
//! an IPv4 address in a known prefix is therefore refused as a whole, whatever
//! the IPv4 address is: IPv4-mapped (::ffff:0:0/96), the deprecated
//! IPv4-compatible (::/96) and NAT64 (64:ff9b::/96, 64:ff9b:1::/48) prefixes lie
//! outside 2000::/3, and Teredo (in 2001::/23) and 6to4 (2002::/16) are listed.
//! A host which reaches IPv4 only through NAT64 and DNS64 can therefore fetch
//! nothing from IPv4-only origins.
//!
//! This is a judgement about the number alone. It cannot recognize a network's
//! own services on public addresses, a translation prefix or tunnel carved out
//! of ordinary global space, or how the host routes a packet. Passing it does
//! not show that an address is safe or reachable from production; egress rules
//! have to be set on the network.

use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

const IPV4_REFUSED: &[(Ipv4Addr, u32)] = &[
    (Ipv4Addr::new(0, 0, 0, 0), 8),       // "this network"
    (Ipv4Addr::new(10, 0, 0, 0), 8),      // private use
    (Ipv4Addr::new(100, 64, 0, 0), 10),   // shared address space
    (Ipv4Addr::new(127, 0, 0, 0), 8),     // loopback
    (Ipv4Addr::new(169, 254, 0, 0), 16),  // link local
    (Ipv4Addr::new(172, 16, 0, 0), 12),   // private use
    (Ipv4Addr::new(192, 0, 0, 0), 24),    // IETF protocol assignments
    (Ipv4Addr::new(192, 0, 2, 0), 24),    // documentation
    (Ipv4Addr::new(192, 31, 196, 0), 24), // AS112
    (Ipv4Addr::new(192, 52, 193, 0), 24), // AMT
    (Ipv4Addr::new(192, 88, 99, 0), 24),  // 6to4 relay anycast, 6a44
    (Ipv4Addr::new(192, 168, 0, 0), 16),  // private use
    (Ipv4Addr::new(192, 175, 48, 0), 24), // AS112
    (Ipv4Addr::new(198, 18, 0, 0), 15),   // benchmarking
    (Ipv4Addr::new(198, 51, 100, 0), 24), // documentation
    (Ipv4Addr::new(203, 0, 113, 0), 24),  // documentation
    (Ipv4Addr::new(224, 0, 0, 0), 4),     // multicast
    (Ipv4Addr::new(240, 0, 0, 0), 4),     // reserved, limited broadcast
];

const IPV6_GLOBAL_UNICAST: (Ipv6Addr, u32) = (Ipv6Addr::new(0x2000, 0, 0, 0, 0, 0, 0, 0), 3);

// The blocks refused inside global unicast space.
const IPV6_REFUSED: &[(Ipv6Addr, u32)] = &[
    // IETF protocol assignments, including Teredo and benchmarking
    (Ipv6Addr::new(0x2001, 0, 0, 0, 0, 0, 0, 0), 23),
    // documentation
    (Ipv6Addr::new(0x2001, 0xdb8, 0, 0, 0, 0, 0, 0), 32),
    // 6to4
    (Ipv6Addr::new(0x2002, 0, 0, 0, 0, 0, 0, 0), 16),
    // AS112
    (Ipv6Addr::new(0x2620, 0x4f, 0x8000, 0, 0, 0, 0, 0), 48),
    // documentation
    (Ipv6Addr::new(0x3fff, 0, 0, 0, 0, 0, 0, 0), 20),
];

pub(crate) fn is_public(address: IpAddr) -> bool {
    match address {
        IpAddr::V4(address) => !IPV4_REFUSED.iter().any(|&(network, length)| {
            (address.to_bits() ^ network.to_bits()) >> (32 - length) == 0
        }),
        IpAddr::V6(address) => {
            let within = |&(network, length): &(Ipv6Addr, u32)| {
                (address.to_bits() ^ network.to_bits()) >> (128 - length) == 0
            };
            within(&IPV6_GLOBAL_UNICAST) && !IPV6_REFUSED.iter().any(within)
        }
    }
}
