# Anatomical assets

`public/models/anatomy.glb` and `anatomy.json` are derived works, shared under **CC BY-SA 4.0**.

Credit when you reuse them:

- BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution-Share Alike 2.1 Japan.
- Z-Anatomy, the libre 3D atlas of anatomy, CC BY-SA 4.0.
- Cranial nerves in Z-Anatomy: "Cranial Nerves and Foramina" by the University of Dundee, CAHID, CC BY 4.0.

Z-Anatomy also contains non-commercial models of the inner ear and the kidney. **None of those are used here.**

Changes made: extraction, decimation, registration of the skin to the Z-Anatomy frame, removal of everything below the waist, fusion of head, ears and closed eyelids into one surface, a re-posed (relaxed) soft palate, re-seated palatine tonsils, hand-modelled turbinates and phrenic nerves, clothing and bedding from a cloth simulation, ambient occlusion, and a composed midsagittal section. The scripts are in `pipeline/`.
