; synthetic file with one planted defect per check
G21
G90
M82
G92 E0
G1 X5 Y5 ; no feed set yet (GCA004)
G1 Z0.2 F1800
G1 X1.2.3 Y5 ; bad number (GCA001)
G2 X10 Y10 I5 J0 ; arc (GCA003)
G1 X10 Y10
G1 X30 Y10 E0.665 F12000 ; flow above limit (GCA006)
G10 ; firmware retract (GCA007)
G1 Z0 F600
G1 X10 Y10 F6000
G1 X30 Y10 E1.33 F1800 ; extrude at Z0 (GCA008)
G1 Z0.2 F600
G1 X250 Y10 E1.995 F1800 ; outside bed (GCA010)
T1 ; tool change (GCA002)
